from sqlalchemy import JSON, DateTime, Enum, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class ChatSession(Base):
    __tablename__ = "chat_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=True, index=True)
    guest_id: Mapped[str] = mapped_column(String(64), nullable=True, index=True)
    village_id: Mapped[int] = mapped_column(Integer, nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(200), default="乡村文旅 Agent 会话")
    context_summary: Mapped[str] = mapped_column(Text, default="")
    state_json: Mapped[dict] = mapped_column(JSON, default=dict)
    share_token: Mapped[str] = mapped_column(String(64), nullable=True, index=True)
    shared_at = mapped_column(DateTime, nullable=True)
    created_at = mapped_column(DateTime, server_default=func.now())
    updated_at = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())
    deleted_at = mapped_column(DateTime, nullable=True)

    messages = relationship("ChatMessage", back_populates="session", cascade="all, delete-orphan")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("chat_sessions.id"), index=True)
    role: Mapped[str] = mapped_column(Enum("user", "assistant", "tool", name="message_role"))
    content: Mapped[str] = mapped_column(Text)
    input_type: Mapped[str] = mapped_column(Enum("text", "voice", "image", "system", name="input_type"), default="text")
    model_name: Mapped[str] = mapped_column(String(100), default="")
    reasoning: Mapped[str] = mapped_column(Text, default="")
    source_refs: Mapped[dict] = mapped_column(JSON, default=list)
    created_at = mapped_column(DateTime, server_default=func.now())

    session = relationship("ChatSession", back_populates="messages")


class AgentToolCall(Base):
    __tablename__ = "agent_tool_calls"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("chat_sessions.id"), index=True)
    tool_name: Mapped[str] = mapped_column(String(80), index=True)
    arguments_json: Mapped[dict] = mapped_column(JSON, default=dict)
    result_json: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(30), default="success")
    elapsed_ms: Mapped[int] = mapped_column(Integer, default=0)
    error_message: Mapped[str] = mapped_column(Text, default="")
    created_at = mapped_column(DateTime, server_default=func.now())

