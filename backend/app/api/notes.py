from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.models import User, Note, NoteLike
from app.api.auth import get_current_user

router = APIRouter(prefix="/api/notes", tags=["notes"])

NOTE_TTL_HOURS = 24


def _is_expired(n: Note) -> bool:
    if not n.created_at:
        return False
    return (datetime.utcnow() - n.created_at) > timedelta(hours=NOTE_TTL_HOURS)


def note_to_dict(n: Note, db: Session, viewer_id: int | None = None) -> dict:
    u = db.query(User).filter(User.id == n.user_id).first()
    likes = db.query(NoteLike).filter(NoteLike.note_id == n.id).all()
    liked_by_me = any(l.user_id == viewer_id for l in likes) if viewer_id else False
    expires_at = (n.created_at + timedelta(hours=NOTE_TTL_HOURS)) if n.created_at else None
    return {
        "id": n.id,
        "user_id": n.user_id,
        "username": u.username if u else "",
        "full_name": (u.full_name or u.username) if u else "",
        "avatar": u.avatar if u else None,
        "content": n.content,
        "music_title": n.music_title,
        "music_artist": n.music_artist,
        "music_url": n.music_url,
        "music_preview_url": n.music_preview_url,
        "music_artwork": n.music_artwork,
        "music_start": n.music_start,
        "music_end": n.music_end,
        "music_youtube_id": n.music_youtube_id,
        "likes_count": len(likes),
        "liked_by_me": liked_by_me,
        "created_at": n.created_at.isoformat() if n.created_at else "",
        "expires_at": expires_at.isoformat() if expires_at else None,
    }


@router.get("")
def list_notes(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    notes = db.query(Note).order_by(Note.created_at.desc()).limit(100).all()
    live = [n for n in notes if not _is_expired(n)]
    return {"notes": [note_to_dict(n, db, current_user.id) for n in live]}


@router.get("/me")
def my_note(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    note = db.query(Note).filter(Note.user_id == current_user.id).order_by(Note.created_at.desc()).first()
    if not note or _is_expired(note):
        return {"note": None}
    return {"note": note_to_dict(note, db, current_user.id)}


@router.post("")
def create_note(data: dict, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    content = (data.get("content") or "").strip()
    music_title = (data.get("music_title") or "").strip() or None
    music_artist = (data.get("music_artist") or "").strip() or None
    music_url = (data.get("music_url") or "").strip() or None
    music_preview_url = (data.get("music_preview_url") or "").strip() or None
    music_artwork = (data.get("music_artwork") or "").strip() or None
    music_youtube_id = (data.get("music_youtube_id") or "").strip() or None

    music_start = data.get("music_start")
    music_end = data.get("music_end")
    if music_start is not None:
        try: music_start = float(music_start)
        except (TypeError, ValueError): music_start = None
    if music_end is not None:
        try: music_end = float(music_end)
        except (TypeError, ValueError): music_end = None
    if music_start is not None:
        music_start = max(0.0, music_start)
    if music_start is not None and music_end is not None and music_end <= music_start:
        raise HTTPException(status_code=400, detail="Music end must be after start")
    if music_start is not None and music_end is not None and music_end - music_start > 20:
        music_end = music_start + 20

    if not content and not music_title:
        raise HTTPException(status_code=400, detail="Add text or a song")
    if len(content) > 120:
        raise HTTPException(status_code=400, detail="Note text too long")

    db.query(Note).filter(Note.user_id == current_user.id).delete()
    note = Note(
        user_id=current_user.id,
        content=content,
        music_title=music_title,
        music_artist=music_artist,
        music_url=music_url,
        music_preview_url=music_preview_url,
        music_artwork=music_artwork,
        music_start=music_start,
        music_end=music_end,
        music_youtube_id=music_youtube_id,
        created_at=datetime.utcnow(),
    )
    db.add(note); db.commit(); db.refresh(note)
    return {"note": note_to_dict(note, db, current_user.id)}


@router.delete("")
def delete_note(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    mine = db.query(Note).filter(Note.user_id == current_user.id).all()
    for n in mine:
        db.query(NoteLike).filter(NoteLike.note_id == n.id).delete()
        db.delete(n)
    db.commit()
    return {"message": "Note removed"}


@router.post("/{note_id}/like")
def like_note(note_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    if note.user_id == current_user.id:
        raise HTTPException(status_code=400, detail="You can't like your own note")
    existing = db.query(NoteLike).filter(
        NoteLike.note_id == note_id, NoteLike.user_id == current_user.id).first()
    if existing:
        db.delete(existing); db.commit()
        return {"liked": False}
    db.add(NoteLike(note_id=note_id, user_id=current_user.id))
    db.commit()
    return {"liked": True}
