import json
import os
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.db.database import get_db, SessionLocal
from app.models import User
from app.api.auth import get_current_user
from app.core.config import VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY, VAPID_CLAIMS_EMAIL
from pywebpush import webpush, WebPushException

router = APIRouter(prefix="/api/messages/push", tags=["push"])

# In-memory subscriptions store. Format: { user_id: [subscription_dict, ...] }
# Persist to DB in production — this works for dev.
SUBSCRIPTIONS = {}


class PushSubscription(BaseModel):
    endpoint: str
    keys: dict


@router.get("/public-key")
def get_public_key():
    if not VAPID_PUBLIC_KEY:
        raise HTTPException(status_code=503, detail="Push notifications not configured")
    return {"publicKey": VAPID_PUBLIC_KEY}


@router.post("/subscribe")
def subscribe(sub: PushSubscription, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    uid = current_user.id
    existing = SUBSCRIPTIONS.get(uid, [])
    # Remove duplicates by endpoint
    existing = [s for s in existing if s.get("endpoint") != sub.endpoint]
    existing.append(sub.dict())
    SUBSCRIPTIONS[uid] = existing
    print(f"[push] Subscribed user {uid} — total subs: {len(existing)}")
    return {"message": "Subscribed"}


@router.post("/unsubscribe")
def unsubscribe(data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    uid = current_user.id
    endpoint = data.get("endpoint")
    SUBSCRIPTIONS[uid] = [s for s in SUBSCRIPTIONS.get(uid, []) if s.get("endpoint") != endpoint]
    return {"message": "Unsubscribed"}


def send_push_to_user(user_id: int, title: str, body: str, url: str = "/messages", is_call: bool = False):
    """Send a push notification to all of a user's subscribed devices."""
    if not VAPID_PRIVATE_KEY or not VAPID_PUBLIC_KEY:
        print(f"[push] VAPID keys missing — skipping push to user {user_id}")
        return
    subs = SUBSCRIPTIONS.get(user_id, [])
    if not subs:
        print(f"[push] No subscriptions for user {user_id}")
        return
    payload = json.dumps({
        "title": title,
        "body": body,
        "type": "call" if is_call else "message",
        "data": {"url": url},
    })
    for sub in subs:
        try:
            webpush(
                subscription_info=sub,
                data=payload,
                vapid_private_key=VAPID_PRIVATE_KEY,
                vapid_claims={"sub": VAPID_CLAIMS_EMAIL},
            )
            print(f"[push] Sent to user {user_id}")
        except WebPushException as e:
            print(f"[push] Failed for {sub.get('endpoint', '?')[:40]}...: {e}")
            # Remove dead subscription
            if e.response and e.response.status_code == 410:
                SUBSCRIPTIONS[user_id] = [s for s in subs if s.get("endpoint") != sub.get("endpoint")]
        except Exception as e:
            print(f"[push] Error: {e}")