from datetime import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime, UniqueConstraint
from app.db.database import Base


class ConversationSettings(Base):
    """
    Per-user settings for a specific conversation.
    One row per (user_id, other_user_id) pair.
    """
    __tablename__ = "conversation_settings"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=False, index=True)
    other_user_id = Column(Integer, nullable=False, index=True)

    is_pinned = Column(Boolean, default=False)
    is_muted = Column(Boolean, default=False)
    is_archived = Column(Boolean, default=False)
    wallpaper = Column(String(120), nullable=True)   # name of preset or URL

    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("user_id", "other_user_id", name="unique_user_conv_settings"),
    )