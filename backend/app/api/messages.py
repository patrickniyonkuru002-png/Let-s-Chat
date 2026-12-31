import os
import uuid
import asyncio
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models import (
    User, Message, MessageReaction,
    Conversation, ConversationParticipant, ConversationSettings,
)
from app.api.auth import get_current_user
from app.websocket.manager import manager
from app.core.config import UPLOAD_DIR

router = APIRouter(prefix="/api/messages", tags=["messages"])

ALLOWED_IMAGE = {"image/jpeg", "image/png", "image/gif", "image/webp"}
ALLOWED_VIDEO = {"video/mp4", "video/webm", "video/quicktime"}
MAX_UPLOAD_BYTES = 50 * 1024 * 1024


# ─── Helpers ──────────────────────────────────────────────────────────────

def get_or_create_dm(db: Session, user_a: int, user_b: int) -> Conversation:
    convs = db.query(Conversation).filter(Conversation.is_group == False).all()
    for conv in convs:
        pids = {p.user_id for p in db.query(ConversationParticipant).filter(
            ConversationParticipant.conversation_id == conv.id).all()}
        if pids == {user_a, user_b}:
            return conv
    conv = Conversation(is_group=False)
    db.add(conv); db.commit(); db.refresh(conv)
    db.add(ConversationParticipant(conversation_id=conv.id, user_id=user_a))
    db.add(ConversationParticipant(conversation_id=conv.id, user_id=user_b))
    db.commit()
    return conv


def get_or_create_conversation(db: Session, user_a: int, user_b: int) -> Conversation:
    return get_or_create_dm(db, user_a, user_b)


def _deleted_for_ids(raw):
    if not raw:
        return set()
    out = set()
    for part in raw.split(","):
        try:
            out.add(int(part.strip()))
        except ValueError:
            pass
    return out


def _message_is_hidden_for(m: Message, viewer_id: int) -> bool:
    return viewer_id in _deleted_for_ids(m.deleted_for)


def _reactions_for(m: Message, db: Session) -> list[dict]:
    rows = db.query(MessageReaction).filter(MessageReaction.message_id == m.id).all()
    groups: dict[str, list[int]] = {}
    for r in rows:
        groups.setdefault(r.emoji, []).append(r.user_id)
    return [{"emoji": e, "user_ids": ids, "count": len(ids)} for e, ids in groups.items()]


def message_to_dict(m: Message, db: Session, viewer_id: int | None = None) -> dict:
    reply_to = None
    if m.reply_to_id:
        parent = db.query(Message).filter(Message.id == m.reply_to_id).first()
        if parent:
            p_user = db.query(User).filter(User.id == parent.sender_id).first()
            reply_to = {
                "id": parent.id, "content": parent.content,
                "sender_id": parent.sender_id,
                "username": p_user.username if p_user else "",
                "message_type": parent.message_type or "text",
            }
    base = {
        "id": m.id, "conversation_id": m.conversation_id,
        "sender_id": m.sender_id, "content": m.content,
        "message_type": m.message_type or "text",
        "voice_duration": m.voice_duration,
        "media_url": m.media_url, "media_thumb": m.media_thumb, "media_mime": m.media_mime,
        "reply_to": reply_to,
        "is_read": bool(m.is_read), "is_pinned": bool(m.is_pinned),
        "is_deleted": bool(m.is_deleted),
        "edited_at": m.edited_at.isoformat() if m.edited_at else None,
        "created_at": m.created_at.isoformat() if m.created_at else "",
        "reactions": _reactions_for(m, db),
    }
    if m.is_deleted:
        base["content"] = ""
        base["message_type"] = "deleted"
        base["media_url"] = None
        base["media_thumb"] = None
        base["reactions"] = []
    return base


def _sender_info(m: Message, db: Session) -> dict:
    u = db.query(User).filter(User.id == m.sender_id).first()
    if not u:
        return {"id": m.sender_id, "username": "", "full_name": "", "avatar": None}
    return {
        "id": u.id, "username": u.username,
        "full_name": u.full_name or u.username,
        "avatar": u.avatar,
        "is_active_recent": _is_active_recent(u),
    }


def _is_active_recent(u: User) -> bool:
    ts = u.last_active_at or u.last_seen
    if not ts:
        return False
    return (datetime.utcnow() - ts).total_seconds() < 600


def _get_or_create_settings(db: Session, user_id: int, other_id: int) -> ConversationSettings:
    s = db.query(ConversationSettings).filter(
        ConversationSettings.user_id == user_id,
        ConversationSettings.other_user_id == other_id,
    ).first()
    if not s:
        s = ConversationSettings(user_id=user_id, other_user_id=other_id)
        db.add(s); db.commit(); db.refresh(s)
    return s


async def _broadcast_message(recipient_id: int, message_dict: dict):
    """Deliver a persisted message to its recipient over the active socket."""
    await manager.send_to_user(recipient_id, {
        "type": "message", "message": message_dict,
    })


# ─── Conversations list ───────────────────────────────────────────────────

@router.get("/conversations")
def get_conversations(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    my_rows = db.query(ConversationParticipant).filter(
        ConversationParticipant.user_id == current_user.id).all()
    result = []

    for row in my_rows:
        cid = row.conversation_id
        conv = db.query(Conversation).filter(Conversation.id == cid).first()
        if not conv:
            continue

        participants = db.query(ConversationParticipant).filter(
            ConversationParticipant.conversation_id == cid).all()
        other_rows = [p for p in participants if p.user_id != current_user.id]

        if conv.is_group:
            display_name = conv.group_name or "Group"
            avatar = conv.group_avatar
            other_user_id = None
            online = False
            last_seen = None
            uname = None
        else:
            if not other_rows:
                continue
            other_user = db.query(User).filter(User.id == other_rows[0].user_id).first()
            if not other_user:
                continue
            display_name = other_user.full_name or other_user.username
            avatar = other_user.avatar
            other_user_id = other_user.id
            online = bool(other_user.is_online)
            last_seen = other_user.last_seen.isoformat() if other_user.last_seen else None
            uname = other_user.username

        all_msgs = db.query(Message).filter(
            Message.conversation_id == cid, Message.is_deleted == False,
        ).order_by(Message.created_at.desc()).all()
        last_msg = None
        for m in all_msgs:
            if not _message_is_hidden_for(m, current_user.id):
                last_msg = m
                break

        unread_msgs = db.query(Message).filter(
            Message.conversation_id == cid, Message.sender_id != current_user.id,
            Message.is_read == False, Message.is_deleted == False,
        ).all()
        unread = sum(1 for m in unread_msgs if not _message_is_hidden_for(m, current_user.id))

        preview = "Tap to start chatting"
        if last_msg:
            t = last_msg.message_type
            if t == "voice": preview = "🎤 Voice message"
            elif t == "call": preview = last_msg.content or "📞 Call"
            elif t == "image": preview = "📷 Photo"
            elif t == "video": preview = "🎬 Video"
            elif t == "sticker": preview = "🧩 Sticker"
            else: preview = last_msg.content or ""

        settings = None
        if not conv.is_group and other_user_id:
            settings = db.query(ConversationSettings).filter(
                ConversationSettings.user_id == current_user.id,
                ConversationSettings.other_user_id == other_user_id,
            ).first()

        result.append({
            "id": other_user_id,
            "conversation_id": cid,
            "is_group": bool(conv.is_group),
            "group_name": conv.group_name if conv.is_group else None,
            "user": display_name,
            "username": uname,
            "avatar": avatar,
            "lastMessage": preview,
            "time": last_msg.created_at.isoformat() if last_msg else "",
            "unread": unread,
            "online": online,
            "last_seen": last_seen,
            "category": conv.category,
            "pinned": bool(settings.is_pinned) if settings else False,
            "muted": bool(settings.is_muted) if settings else False,
            "archived": bool(settings.is_archived) if settings else False,
            "wallpaper": settings.wallpaper if settings else None,
            "participants_count": len(participants) if conv.is_group else 2,
        })

    result.sort(key=lambda c: (
        not c["pinned"],
        -(datetime.fromisoformat(c["time"]).timestamp() if c["time"] else 0),
    ))
    return {"conversations": result}


# ─── Group chat routes ────────────────────────────────────────────────────

@router.post("/groups")
def create_group(data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    name = (data.get("name") or "").strip()
    member_ids = data.get("member_ids") or []
    if not name:
        raise HTTPException(status_code=400, detail="Group name is required")
    if len(member_ids) < 1:
        raise HTTPException(status_code=400, detail="Add at least one other member")

    conv = Conversation(is_group=True, group_name=name, created_by=current_user.id)
    db.add(conv); db.commit(); db.refresh(conv)

    db.add(ConversationParticipant(conversation_id=conv.id, user_id=current_user.id, is_admin=True))
    seen = {current_user.id}
    for uid in member_ids:
        try:
            uid_int = int(uid)
        except (ValueError, TypeError):
            continue
        if uid_int in seen:
            continue
        if not db.query(User).filter(User.id == uid_int).first():
            continue
        db.add(ConversationParticipant(conversation_id=conv.id, user_id=uid_int, is_admin=False))
        seen.add(uid_int)
    db.commit()
    return {"conversation_id": conv.id, "group_name": name}


@router.get("/groups/{conversation_id}")
def get_group_info(conversation_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    if not conv or not conv.is_group:
        raise HTTPException(status_code=404, detail="Group not found")
    parts = db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id).all()
    members = []
    for p in parts:
        u = db.query(User).filter(User.id == p.user_id).first()
        if u:
            members.append({
                "id": u.id, "username": u.username,
                "full_name": u.full_name or u.username,
                "avatar": u.avatar,
                "is_admin": bool(p.is_admin),
                "is_online": bool(u.is_online),
                "is_active_recent": _is_active_recent(u),
            })
    return {
        "id": conv.id, "name": conv.group_name, "avatar": conv.group_avatar,
        "created_by": conv.created_by, "members": members,
    }


@router.post("/groups/{conversation_id}/members")
def add_group_member(conversation_id: int, data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = db.query(Conversation).filter(Conversation.id == conversation_id, Conversation.is_group == True).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Group not found")
    uid = data.get("user_id")
    if not uid:
        raise HTTPException(status_code=400, detail="user_id required")
    if db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id,
        ConversationParticipant.user_id == int(uid),
    ).first():
        return {"message": "Already a member"}
    db.add(ConversationParticipant(conversation_id=conversation_id, user_id=int(uid), is_admin=False))
    db.commit()
    return {"message": "Added"}


@router.delete("/groups/{conversation_id}/members/{user_id}")
def remove_group_member(conversation_id: int, user_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = db.query(Conversation).filter(Conversation.id == conversation_id, Conversation.is_group == True).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Group not found")
    my_part = db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id,
        ConversationParticipant.user_id == current_user.id,
    ).first()
    if not my_part or not my_part.is_admin:
        raise HTTPException(status_code=403, detail="Only admins can remove members")
    db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id,
        ConversationParticipant.user_id == user_id,
    ).delete()
    db.commit()
    return {"message": "Removed"}


@router.put("/groups/{conversation_id}/name")
def rename_group(conversation_id: int, data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = db.query(Conversation).filter(Conversation.id == conversation_id, Conversation.is_group == True).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Group not found")
    my_part = db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id,
        ConversationParticipant.user_id == current_user.id,
    ).first()
    if not my_part or not my_part.is_admin:
        raise HTTPException(status_code=403, detail="Only admins can rename")
    conv.group_name = (data.get("name") or conv.group_name).strip()
    db.commit()
    return {"message": "Renamed", "name": conv.group_name}


@router.put("/groups/{conversation_id}/avatar")
def set_group_avatar(conversation_id: int, data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = db.query(Conversation).filter(Conversation.id == conversation_id, Conversation.is_group == True).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Group not found")
    part = db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id,
        ConversationParticipant.user_id == current_user.id,
    ).first()
    if not part or not part.is_admin:
        raise HTTPException(status_code=403, detail="Only admins can change the group photo")
    conv.group_avatar = (data.get("avatar") or "").strip() or None
    db.commit()
    return {"message": "Group photo updated", "avatar": conv.group_avatar}


@router.delete("/groups/{conversation_id}")
def delete_group(conversation_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = db.query(Conversation).filter(Conversation.id == conversation_id, Conversation.is_group == True).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Group not found")
    if conv.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Only the group creator can delete the group")
    db.query(ConversationParticipant).filter(ConversationParticipant.conversation_id == conversation_id).delete()
    db.delete(conv)
    db.commit()
    return {"message": "Group deleted"}


# ─── Conversation messages ────────────────────────────────────────────────

@router.get("/conversation/{conversation_id}")
def get_group_messages(conversation_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    part = db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id,
        ConversationParticipant.user_id == current_user.id,
    ).first()
    if not part:
        raise HTTPException(status_code=403, detail="Not a participant")

    messages = db.query(Message).filter(
        Message.conversation_id == conversation_id,
    ).order_by(Message.created_at.asc()).all()

    for m in messages:
        if m.sender_id != current_user.id and not m.is_read:
            m.is_read = True
    db.commit()

    visible = [m for m in messages if not _message_is_hidden_for(m, current_user.id)]
    out = []
    for m in visible:
        d = message_to_dict(m, db, current_user.id)
        d["sender"] = _sender_info(m, db)
        out.append(d)
    return {"conversation_id": conversation_id, "messages": out}


@router.post("/conversation/{conversation_id}")
async def send_group_message(conversation_id: int, data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    part = db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conversation_id,
        ConversationParticipant.user_id == current_user.id,
    ).first()
    if not part:
        raise HTTPException(status_code=403, detail="Not a participant")

    message = Message(
        conversation_id=conversation_id, sender_id=current_user.id,
        content=data.get("message", ""),
        message_type=data.get("message_type", "text"),
        voice_duration=data.get("voice_duration"),
        reply_to_id=data.get("reply_to_id"),
        media_url=data.get("media_url"),
        media_thumb=data.get("media_thumb"),
        media_mime=data.get("media_mime"),
    )
    db.add(message); db.commit(); db.refresh(message)
    d = message_to_dict(message, db, current_user.id)
    d["sender"] = _sender_info(message, db)

    # Broadcast to all OTHER participants in real time
    try:
        others = db.query(ConversationParticipant).filter(
            ConversationParticipant.conversation_id == conversation_id,
            ConversationParticipant.user_id != current_user.id,
        ).all()
        for p in others:
            await _broadcast_message(p.user_id, d)
    except Exception as e:
        print(f"[group broadcast] failed: {e}")

    return d


@router.put("/conversation/{conversation_id}/mark-read")
def mark_group_read(conversation_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(Message).filter(
        Message.conversation_id == conversation_id,
        Message.sender_id != current_user.id,
        Message.is_read == False,
    ).update({"is_read": True})
    db.commit()
    return {"message": "Marked as read"}


# ─── Message actions ──────────────────────────────────────────────────────

@router.post("/message/{message_id}/react")
def react_to_message(message_id: int, data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    emoji = (data.get("emoji") or "").strip()
    if not emoji or len(emoji) > 16:
        raise HTTPException(status_code=400, detail="Valid emoji required")
    m = db.query(Message).filter(Message.id == message_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Message not found")

    existing = db.query(MessageReaction).filter(
        MessageReaction.message_id == message_id,
        MessageReaction.user_id == current_user.id,
        MessageReaction.emoji == emoji,
    ).first()
    if existing:
        db.delete(existing)
    else:
        db.query(MessageReaction).filter(
            MessageReaction.message_id == message_id,
            MessageReaction.user_id == current_user.id,
        ).delete()
        db.add(MessageReaction(message_id=message_id, user_id=current_user.id, emoji=emoji))
    db.commit()
    return {"reactions": _reactions_for(m, db)}


@router.put("/message/{message_id}/edit")
def edit_message(message_id: int, data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = db.query(Message).filter(Message.id == message_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Message not found")
    if m.sender_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only edit your own messages")
    if m.is_deleted:
        raise HTTPException(status_code=400, detail="Cannot edit a deleted message")
    if m.is_read:
        raise HTTPException(status_code=400, detail="Cannot edit a message after it has been seen")
    if m.message_type != "text":
        raise HTTPException(status_code=400, detail="Only text messages can be edited")
    new_content = (data.get("content") or "").strip()
    if not new_content:
        raise HTTPException(status_code=400, detail="Content cannot be empty")
    m.content = new_content
    m.edited_at = datetime.utcnow()
    db.commit(); db.refresh(m)
    return message_to_dict(m, db, current_user.id)


@router.delete("/message/{message_id}/me")
def delete_message_for_me(message_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = db.query(Message).filter(Message.id == message_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Message not found")
    ids = _deleted_for_ids(m.deleted_for)
    ids.add(current_user.id)
    m.deleted_for = ",".join(str(i) for i in sorted(ids))
    db.commit()
    return {"message": "Hidden for you"}


@router.delete("/message/{message_id}/everyone")
def delete_message_for_everyone(message_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = db.query(Message).filter(Message.id == message_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Message not found")
    if m.sender_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the sender can delete for everyone")
    m.is_deleted = True
    m.content = ""
    db.commit()
    return {"message": "Deleted for everyone"}


@router.put("/message/{message_id}/pin")
def pin_message(message_id: int, data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = db.query(Message).filter(Message.id == message_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Message not found")
    participant = db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == m.conversation_id,
        ConversationParticipant.user_id == current_user.id,
    ).first()
    if not participant:
        raise HTTPException(status_code=403, detail="Not a participant in this conversation")
    m.is_pinned = bool(data.get("pinned", True))
    db.commit()
    return {"message": "Updated", "is_pinned": m.is_pinned}


# ─── Upload ───────────────────────────────────────────────────────────────

@router.post("/upload")
async def upload_media(file: UploadFile = File(...), current_user: User = Depends(get_current_user)):
    mime = (file.content_type or "").lower()
    if mime not in ALLOWED_IMAGE and mime not in ALLOWED_VIDEO:
        raise HTTPException(status_code=400, detail="Only images and videos are allowed")

    chunks = []
    total = 0
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail=f"File too large (max {MAX_UPLOAD_BYTES // (1024 * 1024)} MB)")
        chunks.append(chunk)
    contents = b"".join(chunks)

    ext_map = {
        "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/webp": ".webp",
        "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
    }
    ext = ext_map.get(mime, os.path.splitext(file.filename or "")[1] or ".bin")
    fname = f"{uuid.uuid4().hex}{ext}"
    path = os.path.join(UPLOAD_DIR, fname)
    with open(path, "wb") as f:
        f.write(contents)

    return {
        "url": f"/uploads/{fname}",
        "mime": mime,
        "kind": "image" if mime in ALLOWED_IMAGE else "video",
        "size": len(contents),
    }


# ─── Conversation settings ────────────────────────────────────────────────

@router.get("/settings/{other_user_id}")
def get_conversation_settings(other_user_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = _get_or_create_settings(db, current_user.id, other_user_id)
    return {
        "is_pinned": bool(s.is_pinned), "is_muted": bool(s.is_muted),
        "is_archived": bool(s.is_archived), "wallpaper": s.wallpaper,
    }


@router.put("/settings/{other_user_id}")
def update_conversation_settings(other_user_id: int, data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = _get_or_create_settings(db, current_user.id, other_user_id)
    for field in ("is_pinned", "is_muted", "is_archived"):
        if field in data:
            setattr(s, field, bool(data[field]))
    if "wallpaper" in data:
        s.wallpaper = data["wallpaper"]
    db.commit(); db.refresh(s)
    return {
        "is_pinned": bool(s.is_pinned), "is_muted": bool(s.is_muted),
        "is_archived": bool(s.is_archived), "wallpaper": s.wallpaper,
    }


_CALL_LOG_IDS = set()

@router.post("/call-log")
def log_call(data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Manual call-log — deduplicated by call_id to prevent double logs."""
    recipient_id = data.get("recipient_id")
    call_type = data.get("call_type", "audio")
    duration = int(data.get("duration", 0) or 0)
    status = data.get("status", "missed")
    call_id = data.get("call_id")

    if not recipient_id:
        raise HTTPException(status_code=400, detail="recipient_id required")

    if call_id:
        if call_id in _CALL_LOG_IDS:
            return {"message": "Already logged"}
        _CALL_LOG_IDS.add(call_id)
        if len(_CALL_LOG_IDS) > 1000:
            _CALL_LOG_IDS.clear()

    other = db.query(User).filter(User.id == recipient_id).first()
    if not other:
        raise HTTPException(status_code=404, detail="User not found")

    conv = get_or_create_dm(db, current_user.id, recipient_id)
    icon = "🎥" if call_type == "video" else "📞"
    label = f"{icon} {duration}s" if status == "answered" else f"{icon} Missed call"

    row_caller = Message(conversation_id=conv.id, sender_id=current_user.id,
                         content=label, message_type="call")
    row_callee = Message(conversation_id=conv.id, sender_id=recipient_id,
                         content=label, message_type="call")
    db.add(row_caller); db.add(row_callee); db.commit()
    return {"message": "Call logged"}


# ═══════════════════════════════════════════════════════════════════════════
# WILDCARD ROUTES — MUST BE LAST
# ═══════════════════════════════════════════════════════════════════════════

@router.get("/{other_user_id}")
def get_messages(other_user_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = get_or_create_dm(db, current_user.id, other_user_id)
    messages = db.query(Message).filter(Message.conversation_id == conv.id).order_by(Message.created_at.asc()).all()

    newly_read_ids = []
    for m in messages:
        if m.sender_id != current_user.id and not m.is_read:
            m.is_read = True
            newly_read_ids.append(m.id)
    db.commit()

    if newly_read_ids:
        try:
            asyncio.create_task(manager.send_to_user(other_user_id, {
                "type": "message:read",
                "reader_id": current_user.id,
                "message_ids": newly_read_ids,
            }))
        except Exception:
            pass

    visible = [m for m in messages if not _message_is_hidden_for(m, current_user.id)]
    return {
        "conversation_id": conv.id,
        "messages": [message_to_dict(m, db, current_user.id) for m in visible],
    }


@router.post("/{other_user_id}")
async def send_message(other_user_id: int, data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    other = db.query(User).filter(User.id == other_user_id).first()
    if not other:
        raise HTTPException(status_code=404, detail="User not found")
    conv = get_or_create_dm(db, current_user.id, other_user_id)
    message = Message(
        conversation_id=conv.id, sender_id=current_user.id,
        content=data.get("message", ""),
        message_type=data.get("message_type", "text"),
        voice_duration=data.get("voice_duration"),
        reply_to_id=data.get("reply_to_id"),
        media_url=data.get("media_url"),
        media_thumb=data.get("media_thumb"),
        media_mime=data.get("media_mime"),
    )
    db.add(message); db.commit(); db.refresh(message)
    message_dict = message_to_dict(message, db, current_user.id)

    # Broadcast to recipient in real time — this is what fixes the "5 second delay"
    await _broadcast_message(other_user_id, message_dict)

    return message_dict


@router.put("/{other_user_id}/mark-read")
def mark_conversation_read(other_user_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = get_or_create_dm(db, current_user.id, other_user_id)
    unread = db.query(Message).filter(
        Message.conversation_id == conv.id,
        Message.sender_id != current_user.id,
        Message.is_read == False,
    ).all()
    ids = [m.id for m in unread]
    for m in unread:
        m.is_read = True
    db.commit()

    if ids:
        try:
            asyncio.create_task(manager.send_to_user(other_user_id, {
                "type": "message:read",
                "reader_id": current_user.id,
                "message_ids": ids,
            }))
        except Exception:
            pass
    return {"message": "Marked as read"}


@router.delete("/{other_user_id}/conversation")
def delete_conversation(other_user_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conv = get_or_create_dm(db, current_user.id, other_user_id)
    db.query(ConversationParticipant).filter(
        ConversationParticipant.conversation_id == conv.id,
        ConversationParticipant.user_id == current_user.id,
    ).delete()
    db.commit()
    return {"message": "Conversation deleted"}


@router.delete("/{message_id}")
def unsend_message(message_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = db.query(Message).filter(Message.id == message_id).first()
    if not m or m.sender_id != current_user.id:
        raise HTTPException(status_code=403, detail="Unauthorized")
    m.is_deleted = True; m.content = ""
    db.commit()
    return {"message": "Unsent"}
