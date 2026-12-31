from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Text, DateTime, ForeignKey, Float, UniqueConstraint,
)
from app.db.database import Base


class Note(Base):
    __tablename__ = "notes"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    content = Column(String(120), nullable=False, default="")

    music_title = Column(String(150), nullable=True)
    music_artist = Column(String(150), nullable=True)
    music_url = Column(Text, nullable=True)
    music_preview_url = Column(Text, nullable=True)
    music_artwork = Column(Text, nullable=True)
    music_start = Column(Float, nullable=True)
    music_end = Column(Float, nullable=True)
    music_youtube_id = Column(String(20), nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)


class NoteLike(Base):
    __tablename__ = "note_likes"
    id = Column(Integer, primary_key=True, index=True)
    note_id = Column(Integer, ForeignKey("notes.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("note_id", "user_id", name="unique_note_like"),
    )