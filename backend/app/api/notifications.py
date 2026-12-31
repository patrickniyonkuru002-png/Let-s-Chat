from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.models import User, Note, NoteLike, Notification
from app.api.auth import get_current_user

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("")
def list_notifications(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = []

    # Note likes received
    my_notes = db.query(Note).filter(Note.user_id == current_user.id).all()
    my_note_ids = {n.id for n in my_notes}
    if my_note_ids:
        likes = db.query(NoteLike).filter(NoteLike.note_id.in_(my_note_ids)).order_by(NoteLike.created_at.desc()).all()
        for lk in likes:
            liker = db.query(User).filter(User.id == lk.user_id).first()
            if not liker:
                continue
            items.append({
                "id": f"nl-{lk.id}",
                "type": "note_like",
                "created_at": lk.created_at.isoformat() if lk.created_at else "",
                "actor_id": liker.id,
                "actor_username": liker.username,
                "actor_name": liker.full_name or liker.username,
                "actor_avatar": liker.avatar,
                "text": f"{liker.full_name or liker.username} liked your note",
            })

    # Generic Notification rows (from earlier features)
    try:
        rows = db.query(Notification).filter(Notification.user_id == current_user.id).order_by(
            Notification.created_at.desc()).limit(50).all()
        for n in rows:
            actor = db.query(User).filter(User.id == n.actor_id).first() if getattr(n, "actor_id", None) else None
            items.append({
                "id": f"n-{n.id}",
                "type": getattr(n, "type", "generic"),
                "created_at": n.created_at.isoformat() if getattr(n, "created_at", None) else "",
                "actor_id": actor.id if actor else None,
                "actor_username": actor.username if actor else "",
                "actor_name": (actor.full_name or actor.username) if actor else "",
                "actor_avatar": actor.avatar if actor else None,
                "text": getattr(n, "text", "New notification"),
            })
    except Exception:
        pass

    # Sort newest first
    items.sort(key=lambda x: x["created_at"], reverse=True)
    return {"notifications": items}


@router.put("/{notif_id}/read")
def mark_read(notif_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    # Soft no-op — we keep likes as the source of truth
    return {"ok": True}


@router.put("/read-all")
def mark_all_read(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"ok": True}