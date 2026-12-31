import asyncio
import os
from datetime import datetime
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File, Depends, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from jose import jwt
from sqlalchemy.orm import Session

from app.core.config import ALGORITHM, APP_ENV, CORS_ORIGINS, FRONTEND_URL, SECRET_KEY, UPLOAD_DIR
from app.db.database import Base, engine, SessionLocal
from app.models import User, Message, ConversationParticipant
from app.api.auth import router as auth_router, get_current_user
from app.api.users import router as users_router
from app.api.messages import router as messages_router, get_or_create_dm, message_to_dict
from app.api.notifications import router as notifications_router
from app.api.notes import router as notes_router
from app.websocket.manager import manager

try:
    from app.api.push import router as push_router, send_push_to_user
    _PUSH_OK = True
except Exception as _e:
    push_router = None
    send_push_to_user = None
    _PUSH_OK = False
    print(f"[startup] push router not loaded: {_e}")

try:
    from app.api.music import router as music_router
    _MUSIC_OK = True
except Exception as _e:
    music_router = None
    _MUSIC_OK = False
    print(f"[startup] music router not loaded: {_e}")

try:
    from app.api.support import router as support_router
    _SUPPORT_OK = True
except Exception as _e:
    support_router = None
    _SUPPORT_OK = False
    print(f"[startup] support router not loaded: {_e}")

os.makedirs(UPLOAD_DIR, exist_ok=True)
Base.metadata.create_all(bind=engine)
app = FastAPI(title="Let's Chat API", version="2.0.0", redirect_slashes=False)
app.add_middleware(GZipMiddleware, minimum_size=700)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=APP_ENV == "production",
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def all_exceptions_handler(request: Request, exc: Exception):
    origin = request.headers.get("origin", "*")
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
        headers={
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Methods": "*",
            "Access-Control-Allow-Headers": "*",
        },
    )


app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(messages_router)
app.include_router(notifications_router)
app.include_router(notes_router)
if _MUSIC_OK and music_router is not None:
    app.include_router(music_router)
if _SUPPORT_OK and support_router is not None:
    app.include_router(support_router)
if _PUSH_OK and push_router is not None:
    app.include_router(push_router)


@app.get("/api/health")
def health():
    return {
        "status": "healthy",
        "music": _MUSIC_OK,
        "support": _SUPPORT_OK,
        "push": _PUSH_OK,
    }


@app.post("/api/upload")
async def generic_upload(file: UploadFile = File(...), current_user: User = Depends(get_current_user)):
    import uuid
    ext = os.path.splitext(file.filename or "")[1].lower() or ".bin"
    fname = f"{uuid.uuid4().hex}{ext}"
    path = os.path.join(UPLOAD_DIR, fname)
    content = await file.read()
    with open(path, "wb") as f:
        f.write(content)
    return {"url": f"/uploads/{fname}", "size": len(content), "mime": file.content_type}


# ─── Call state ──────────────────────────────────────────────────────────
ACTIVE_CALLS = {}
CALL_LOGGED = set()   # call_ids that already produced a missed-call message


def _log_missed_call(db: Session, call_id: str, caller_id: int, callee_id: int, call_type: str):
    """
    Create a missed-call message for BOTH users, ONCE per call_id.
    Returns (row_for_caller, row_for_callee) or (None, None) if already logged.
    """
    if call_id in CALL_LOGGED:
        return None, None
    CALL_LOGGED.add(call_id)
    if len(CALL_LOGGED) > 1000:
        CALL_LOGGED.clear()

    conv = get_or_create_dm(db, caller_id, callee_id)
    icon = "🎥" if call_type == "video" else "📞"
    label = f"{icon} Missed call"

    row_for_callee = Message(conversation_id=conv.id, sender_id=caller_id,
                             content=label, message_type="call")
    row_for_caller = Message(conversation_id=conv.id, sender_id=callee_id,
                             content=label, message_type="call")
    db.add(row_for_callee); db.add(row_for_caller); db.commit()
    db.refresh(row_for_callee); db.refresh(row_for_caller)
    return row_for_caller, row_for_callee


async def _call_timeout(call_id, caller_id, callee_id, call_type, delay=30):
    try:
        await asyncio.sleep(delay)
    except asyncio.CancelledError:
        return
    if call_id not in ACTIVE_CALLS:
        return
    ACTIVE_CALLS.pop(call_id, None)

    db = SessionLocal()
    try:
        row_caller, row_callee = _log_missed_call(db, call_id, caller_id, callee_id, call_type)
        if row_caller:
            await manager.send_to_user(caller_id, {
                "type": "call:end", "reason": "timeout", "call_id": call_id,
                "message": message_to_dict(row_caller, db),
            })
        if row_callee:
            await manager.send_to_user(callee_id, {
                "type": "call:end", "reason": "timeout", "call_id": call_id,
                "message": message_to_dict(row_callee, db),
            })
    finally:
        db.close()


def _fire_push_call_invite(callee_id: int, caller_name: str, call_type: str):
    if not _PUSH_OK or send_push_to_user is None:
        return
    try:
        send_push_to_user(
            callee_id,
            title=f"Incoming {call_type} call",
            body=f"{caller_name} is calling you",
            url="/messages",
            is_call=True,
        )
    except Exception as e:
        print(f"[push] call:invite error: {e}")


@app.websocket("/ws/{token}")
async def websocket_endpoint(websocket: WebSocket, token: str):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = int(payload["sub"])
    except Exception:
        await websocket.close(code=1008)
        return

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            await websocket.close(code=1008)
            return

        now = datetime.utcnow()
        user.is_online = True
        user.last_seen = now
        user.last_active_at = now
        db.commit()

        await manager.connect(user_id, websocket)
        await manager.broadcast({
            "type": "presence", "user_id": user_id, "online": True,
            "last_seen": now.isoformat() + "Z",
        })

        typing_timers = {}

        while True:
            data = await websocket.receive_json()
            event = data.get("type")

            now = datetime.utcnow()
            user.last_seen = now
            user.last_active_at = now
            db.commit()

            if event == "typing":
                is_typing = bool(data.get("is_typing", False))
                typing_mode = "voice" if data.get("typing_mode") == "voice" else "text"
                conversation_id = data.get("conversation_id")
                if conversation_id:
                    conversation_id = int(conversation_id)
                    sender_is_member = db.query(ConversationParticipant).filter(
                        ConversationParticipant.conversation_id == conversation_id,
                        ConversationParticipant.user_id == user_id,
                    ).first()
                    if not sender_is_member:
                        continue
                    participant_rows = db.query(ConversationParticipant.user_id).filter(
                        ConversationParticipant.conversation_id == conversation_id,
                        ConversationParticipant.user_id != user_id,
                    ).all()
                    recipients = [row[0] for row in participant_rows]
                else:
                    recipient_id = data.get("recipient_id")
                    recipients = [int(recipient_id)] if recipient_id else []

                for recipient_id in recipients:
                    timer_key = (recipient_id, conversation_id, typing_mode) if conversation_id else (recipient_id, typing_mode)
                    payload = {
                        "type": "typing", "user_id": user_id,
                        "is_typing": is_typing,
                        "typing_mode": typing_mode,
                    }
                    if conversation_id:
                        payload["conversation_id"] = conversation_id
                    await manager.send_to_user(recipient_id, payload)
                    old_timer = typing_timers.pop(timer_key, None)
                    if old_timer:
                        old_timer.cancel()
                    if is_typing:
                        async def clear_typing(recipient=recipient_id, sender=user_id, conv_id=conversation_id, mode=typing_mode):
                            try:
                                await asyncio.sleep(10.0 if mode == "voice" else 2.0)
                                clear_payload = {
                                    "type": "typing", "user_id": sender,
                                    "is_typing": False,
                                    "typing_mode": mode,
                                }
                                if conv_id:
                                    clear_payload["conversation_id"] = conv_id
                                await manager.send_to_user(recipient, clear_payload)
                            except: pass
                        typing_timers[timer_key] = asyncio.create_task(clear_typing())

            elif event == "message":
                rid = data.get("recipient_id")
                if rid:
                    await manager.send_to_user(int(rid), {"type": "message", "message": data.get("message")})
                    target_id = int(rid)
                    for timer_key, timer in list(typing_timers.items()):
                        if (isinstance(timer_key, tuple) and timer_key[0] == target_id) or timer_key == target_id:
                            timer.cancel()
                            typing_timers.pop(timer_key, None)

            elif event == "call:invite":
                rid = data.get("recipient_id")
                if not rid:
                    continue
                call_id, call_type = data.get("call_id"), data.get("call_type", "audio")
                for cid, info in list(ACTIVE_CALLS.items()):
                    if info["caller"] == user_id:
                        try: info["task"].cancel()
                        except: pass
                        ACTIVE_CALLS.pop(cid, None)
                task = asyncio.create_task(_call_timeout(call_id, user_id, int(rid), call_type, 30))
                ACTIVE_CALLS[call_id] = {
                    "caller": user_id, "callee": int(rid),
                    "call_type": call_type, "task": task,
                }
                await manager.send_to_user(int(rid), {
                    "type": "call:invite", "call_id": call_id, "call_type": call_type,
                    "from_user_id": user_id, "from_username": user.username,
                    "from_full_name": user.full_name or user.username,
                    "from_avatar": user.avatar,
                })
                _fire_push_call_invite(int(rid), user.full_name or user.username, call_type)

            elif event == "call:accept":
                call_id = data.get("call_id")
                info = ACTIVE_CALLS.pop(call_id, None)
                if info:
                    try: info["task"].cancel()
                    except: pass
                caller_id = info["caller"] if info else data.get("recipient_id")
                await manager.send_to_user(int(caller_id), {"type": "call:accept", "call_id": call_id})

            elif event in ["call:decline", "call:end"]:
                call_id = data.get("call_id")
                status = data.get("status")
                duration = int(data.get("duration", 0) or 0)
                info = ACTIVE_CALLS.pop(call_id, None)
                if info:
                    try: info["task"].cancel()
                    except: pass
                caller_id = info["caller"] if info else data.get("recipient_id")
                call_type = info["call_type"] if info else data.get("call_type", "audio")

                if status in ["missed", "canceled", "declined"]:
                    db2 = SessionLocal()
                    try:
                        row_caller, row_callee = _log_missed_call(db2, call_id, caller_id, user_id, call_type)
                        if row_caller:
                            await manager.send_to_user(caller_id, {
                                "type": "call:end", "reason": status, "call_id": call_id,
                                "message": message_to_dict(row_caller, db2),
                            })
                        if row_callee:
                            await manager.send_to_user(user_id, {
                                "type": "call:end", "reason": status, "call_id": call_id,
                                "message": message_to_dict(row_callee, db2),
                            })
                    finally:
                        db2.close()
                else:
                    rid = data.get("recipient_id")
                    if rid and not info:
                        await manager.send_to_user(int(rid), {
                            "type": "call:end", "reason": status, "call_id": call_id,
                        })

            elif event in ["webrtc:offer", "webrtc:answer", "webrtc:ice"]:
                rid = data.get("recipient_id")
                if rid:
                    payload = {"type": event}
                    if event == "webrtc:offer":
                        payload["offer"] = data.get("offer")
                    elif event == "webrtc:answer":
                        payload["answer"] = data.get("answer")
                    elif event == "webrtc:ice":
                        payload["candidate"] = data.get("candidate")
                    await manager.send_to_user(int(rid), payload)

    except WebSocketDisconnect:
        now = datetime.utcnow()
        user = db.query(User).filter(User.id == user_id).first()
        if user:
            user.is_online = False
            user.last_seen = now
            user.last_active_at = now
            db.commit()
        manager.disconnect(user_id)
        await manager.broadcast({
            "type": "presence", "user_id": user_id, "online": False,
            "last_seen": now.isoformat() + "Z",
        })
    finally:
        db.close()
