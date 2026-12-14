"""Workflow & Knowledge facade backed by TourForge's native WorkflowEngine.

External Dify containers are no longer required. All workflow execution,
streaming, title generation, and RAG retrieval run natively inside FastAPI
using the visual workflows stored in `ai_workflows` and encrypted API keys.
"""

from __future__ import annotations

import logging
from typing import Any, AsyncIterator

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.services.rag_service import RagService
from app.services.workflow_engine import WorkflowEngine

logger = logging.getLogger("tourforge.workflow")


class DifyService:
    """Backward-compatible facade delegating to TourForge's native WorkflowEngine."""

    def __init__(self):
        self.settings = get_settings()

    def _has_llm_key(self) -> bool:
        return bool(get_settings().deepseek_api_key or get_settings().spark_api_key)

    def status(self) -> dict:
        llm_ok = self._has_llm_key()
        return {
            "enabled": llm_ok,
            "base_url_configured": True,
            "chatflow_configured": llm_ok,
            "workflow_configured": llm_ok,
            "knowledge_configured": True,
            "title_workflow_configured": llm_ok,
            "integration_mode": "native_workflow_engine",
        }

    def workflow_enabled(self) -> bool:
        return self._has_llm_key()

    def chatflow_enabled(self) -> bool:
        return self._has_llm_key()

    def title_enabled(self) -> bool:
        return self._has_llm_key()

    def knowledge_enabled(self) -> bool:
        return True

    async def retrieve_knowledge(self, query: str, top_k: int = 4) -> list:
        """Retrieve cultural knowledge segments from local MySQL RAG service."""
        db = SessionLocal()
        try:
            hits = RagService().search(db, query, top_k=top_k)
            return [
                {
                    "content": h.get("content") or h.get("snippet") or "",
                    "document_name": h.get("title") or h.get("document_name") or "",
                    "score": float(h.get("score") or 1.0),
                }
                for h in hits
            ]
        except Exception as exc:
            logger.warning("本地知识库检索异常: %s", exc)
            return []
        finally:
            db.close()

    async def run_chatflow(self, *, message: str, session_id: int, guest_id: str = "", village_id: int = 1, conversation_id: str = "") -> dict:
        if not self.chatflow_enabled():
            return {"enabled": False, "reason": "未配置大模型 API Key"}
        db = SessionLocal()
        try:
            engine = WorkflowEngine(db)
            wf, _ = engine.get_by_slug("culture-qa", use_published=True)
            if not wf:
                return {"enabled": False, "reason": "未找到 culture-qa 工作流"}
            res = await engine.run(wf, {"query": message, "session_id": session_id, "village_id": village_id}, use_published=True, record_run=False)
            return {"answer": (res.get("outputs") or {}).get("text", ""), "status": res.get("status")}
        finally:
            db.close()

    async def run_title_workflow(self, *, message: str, session_id: int, guest_id: str = "") -> dict:
        if not self.title_enabled():
            return {"enabled": False, "reason": "未配置大模型 API Key"}
        db = SessionLocal()
        try:
            engine = WorkflowEngine(db)
            wf, _ = engine.get_by_slug("session-title", use_published=True)
            if not wf:
                return {"enabled": False, "reason": "未找到 session-title 工作流"}
            res = await engine.run(wf, {"message": message, "session_id": session_id}, use_published=True, record_run=False)
            title = ((res.get("outputs") or {}).get("text") or "").strip()
            return {"data": {"outputs": {"title": title, "text": title}}}
        finally:
            db.close()

    async def run_travel_workflow(
        self,
        *,
        message: str,
        session_id: int,
        guest_id: str = "",
        village_id: int = 1,
        destination: str = "",
        days: int = 1,
        people: int = 2,
        budget: int = 600,
        interests: str = "",
        itinerary_table: str = "",
        user_location: str = "",
        user_profile: str = "",
        session_context: str = "",
    ) -> dict:
        if not self.workflow_enabled():
            return {"enabled": False, "reason": "未配置大模型 API Key"}
        db = SessionLocal()
        try:
            engine = WorkflowEngine(db)
            wf, _ = engine.get_by_slug("travel-guide", use_published=True)
            if not wf:
                return {"enabled": False, "reason": "未找到 travel-guide 工作流"}
            inputs = {
                "query": message,
                "message": message,
                "destination": destination,
                "days": days,
                "people": people,
                "budget": budget,
                "interests": interests,
                "itinerary_summary": itinerary_table,
                "user_location": user_location,
                "user_profile": user_profile,
                "session_context": session_context,
            }
            res = await engine.run(wf, inputs, use_published=True, record_run=True)
            text = (res.get("outputs") or {}).get("text", "")
            return {"data": {"outputs": {"guide": text, "text": text}}}
        except Exception as exc:
            logger.warning("内置旅行工作流调用失败，已降级：%s", exc)
            return {"enabled": False, "reason": str(exc)}
        finally:
            db.close()

    async def stream_travel_workflow(
        self,
        *,
        message: str,
        session_id: int,
        guest_id: str = "",
        village_id: int = 0,
        destination: str = "",
        days: int = 1,
        people: int = 2,
        budget: int = 600,
        interests: str = "",
        itinerary_table: str = "",
        user_location: str = "",
        user_profile: str = "",
        session_context: str = "",
    ) -> AsyncIterator[tuple[str, Any]]:
        if not self.workflow_enabled():
            return
        db = SessionLocal()
        try:
            engine = WorkflowEngine(db)
            inputs = {
                "query": message,
                "message": message,
                "destination": destination,
                "days": days,
                "people": people,
                "budget": budget,
                "interests": interests,
                "itinerary_summary": itinerary_table,
                "user_location": user_location,
                "user_profile": user_profile,
                "session_context": session_context,
            }
            full_chunks: list[str] = []
            async for ev in engine.stream_by_slug("travel-guide", inputs):
                if ev["type"] == "reasoning":
                    yield ("reasoning", ev["text"])
                elif ev["type"] == "delta":
                    full_chunks.append(ev["text"])
                    yield ("delta", ev["text"])
            if full_chunks:
                yield ("guide", "".join(full_chunks))
        except Exception as exc:
            logger.warning("内置旅行工作流流式执行失败，已降级：%s", exc)
            return
        finally:
            db.close()
