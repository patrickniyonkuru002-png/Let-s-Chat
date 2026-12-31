from datetime import datetime
from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    DateTime,
    Boolean,
    ForeignKey,
    UniqueConstraint,
)
from app.db.database import Base


class Conversation(Base):
    __tablename__ = "conversations"

    id = Column(Integer, primary_key=True, index=True)
    category = Column(String(20), default="primary")
    created_at = Column(DateTime, default=datetime.utcnow)

    is_group = Column(Boolean, default=False)
    group_name = Column(String(100), nullable=True)
    group_avatar = Column(Text, nullable=True)
    created_by = Column(Integer, nullable=True)


class ConversationParticipant(Base):
    __tablename__ = "conversation_participants"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(Integer, ForeignKey("conversations.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    joined_at = Column(DateTime, default=datetime.utcnow)

    is_admin = Column(Boolean, default=False)


class Message(Base):
    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(Integer, ForeignKey("conversations.id"), nullable=False)
    sender_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    content = Column(Text, nullable=False, default="")

    message_type = Column(String(20), default="text")
    voice_duration = Column(Integer, nullable=True)

    media_url = Column(Text, nullable=True)
    media_thumb = Column(Text, nullable=True)
    media_mime = Column(String(80), nullable=True)

    reply_to_id = Column(Integer, ForeignKey("messages.id"), nullable=True)

    is_read = Column(Boolean, default=False)
    is_pinned = Column(Boolean, default=False)
    is_deleted = Column(Boolean, default=False)
    deleted_for = Column(String(255), default="")
    edited_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)


class MessageReaction(Base):
    __tablename__ = "message_reactions"

    id = Column(Integer, primary_key=True, index=True)
    message_id = Column(Integer, ForeignKey("messages.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    emoji = Column(String(16), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("message_id", "user_id", "emoji", name="unique_reaction"),
    )