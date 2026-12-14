from typing import Optional

from sqlalchemy.orm import Session

from app.models import ChatMessage, ChatSession

PLACEHOLDER_TITLES = {"", "乡村文旅 Agent 会话", "新的会话"}


class SessionService:
    def __init__(self, db: Session):
        self.db = db

    def get_or_create(self, session_id: Optional[int], guest_id: Optional[str], village_id: Optional[int]) -> ChatSession:
        if session_id:
            existing = self.db.get(ChatSession, session_id)
            if existing:
                return existing
        session = ChatSession(guest_id=guest_id, village_id=village_id, state_json={})
        self.db.add(session)
        self.db.flush()
        return session

    def add_message(self, session_id: int, role: str, content: str, input_type: str = "text", model_name: str = "", source_refs=None, reasoning: str = "") -> ChatMessage:
        message = ChatMessage(
            session_id=session_id,
            role=role,
            content=content,
            input_type=input_type,
            model_name=model_name,
            reasoning=reasoning or "",
            source_refs=source_refs or [],
        )
        self.db.add(message)
        self.db.flush()
        return message

    def maybe_title(self, session: ChatSession, first_message: str) -> None:
        """用首条用户消息为尚未命名的会话生成一个可读标题。"""
        if (session.title or "") not in PLACEHOLDER_TITLES:
            return
        text = " ".join((first_message or "").split())
        if not text:
            return
        session.title = text[:30] + ("…" if len(text) > 30 else "")

