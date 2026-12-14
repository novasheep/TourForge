from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from datetime import datetime
import json

from app.agents.orchestrator import XiangjianAgent
from app.services.private_access import authenticated_actor, owner_key, owned_session
from app.core.database import get_db
from app.models import ChatMessage, ChatSession
from app.schemas.common import ChatRequest, ChatResponse, SessionRename

router = APIRouter(prefix="/agent", tags=["agent"])


def _owner_key(actor: dict, fallback: str = "") -> str:
    return owner_key(actor)


def _owner_candidates(actor: dict, fallback: str = "") -> list[str]:
    # Client guest_id and legacy username strings cannot confer ownership.
    return [owner_key(actor)]


def _can_view_all_sessions(actor: dict, guest_id: str = "") -> bool:
    # This is a personal-history endpoint, including when an admin uses it.
    return False


def _session_dict(item: ChatSession) -> dict:
    return {
        "id": item.id,
        "title": item.title,
        "village_id": item.village_id,
        "updated_at": item.updated_at,
        "deleted_at": item.deleted_at,
    }


def _get_scoped_session(db: Session, session_id: int, actor: dict, guest_id: str = "") -> ChatSession:
    return owned_session(db, session_id, actor, allow_deleted=True)


@router.post("/chat", response_model=ChatResponse)
async def chat(request: ChatRequest, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    guest_key = owner_key(actor)
    if request.session_id is not None:
        owned_session(db, request.session_id, actor)
    return await XiangjianAgent(db).chat(request, guest_key=guest_key)


@router.post("/chat/stream")
async def chat_stream(request: ChatRequest, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """SSE 流式对话：逐块返回 {"type": "session|delta|done", ...}。"""
    guest_key = owner_key(actor)
    if request.session_id is not None:
        owned_session(db, request.session_id, actor)

    async def event_source():
        agent = XiangjianAgent(db)
        async for event in agent.chat_stream(request, guest_key=guest_key):
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_source(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
    )


@router.get("/sessions")
def list_sessions(guest_id: str = "", db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    query = db.query(ChatSession).filter(ChatSession.deleted_at.is_(None))
    if not _can_view_all_sessions(actor, guest_id):
        owners = _owner_candidates(actor, guest_id)
        query = query.filter(ChatSession.guest_id.in_(owners)) if owners else query.filter(ChatSession.id < 0)
    return [_session_dict(item) for item in query.order_by(ChatSession.updated_at.desc()).limit(50).all()]


@router.get("/sessions/trash")
def list_trash(
    guest_id: str = "",
    page: int = 1,
    page_size: int = 10,
    keyword: str = "",
    db: Session = Depends(get_db),
    actor: dict = Depends(authenticated_actor),
):
    """会话回收站：按删除时间倒序分页。超过 90 天自动清除（含其消息）。"""
    from datetime import datetime, timedelta

    base = db.query(ChatSession).filter(ChatSession.deleted_at.is_not(None))
    if not _can_view_all_sessions(actor, guest_id):
        owners = _owner_candidates(actor, guest_id)
        base = base.filter(ChatSession.guest_id.in_(owners)) if owners else base.filter(ChatSession.id < 0)

    # 自动清除超过 90 天的会话
    cutoff = datetime.now() - timedelta(days=90)
    expired = base.filter(ChatSession.deleted_at < cutoff).all()
    for row in expired:
        db.query(ChatMessage).filter(ChatMessage.session_id == row.id).delete(synchronize_session=False)
        db.delete(row)
    if expired:
        db.commit()

    query = db.query(ChatSession).filter(ChatSession.deleted_at.is_not(None))
    if not _can_view_all_sessions(actor, guest_id):
        owners = _owner_candidates(actor, guest_id)
        query = query.filter(ChatSession.guest_id.in_(owners)) if owners else query.filter(ChatSession.id < 0)
    if keyword:
        query = query.filter(ChatSession.title.contains(keyword))
    total = query.count()
    page = max(1, page)
    page_size = max(1, min(page_size, 100))
    rows = query.order_by(ChatSession.deleted_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return {"items": [_session_dict(item) for item in rows], "total": total, "page": page, "page_size": page_size}


@router.get("/sessions/{session_id}/messages")
def list_messages(session_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    owned_session(db, session_id, actor)
    messages = db.query(ChatMessage).filter(ChatMessage.session_id == session_id).order_by(ChatMessage.created_at.asc()).all()
    return [
        {
            "id": item.id,
            "role": item.role,
            "content": item.content,
            "reasoning": item.reasoning or "",
            "input_type": item.input_type,
            "source_refs": item.source_refs,
            "created_at": item.created_at,
        }
        for item in messages
    ]


@router.patch("/sessions/{session_id}")
def rename_session(
    session_id: int,
    payload: SessionRename,
    db: Session = Depends(get_db),
    actor: dict = Depends(authenticated_actor),
):
    session = _get_scoped_session(db, session_id, actor)
    title = payload.title.strip()
    if title:
        session.title = title[:60]
        db.commit()
    return _session_dict(session)


@router.delete("/sessions/{session_id}")
def trash_session(session_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """软删除：移入回收站，可在回收站恢复或彻底删除。"""
    from datetime import datetime

    session = _get_scoped_session(db, session_id, actor)
    session.deleted_at = datetime.now()
    session.share_token = None
    session.shared_at = None
    db.commit()
    return _session_dict(session)


@router.post("/sessions/{session_id}/restore")
def restore_session(session_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    session = _get_scoped_session(db, session_id, actor)
    session.deleted_at = None
    db.commit()
    return _session_dict(session)


@router.delete("/sessions/{session_id}/permanent")
def delete_session_permanent(session_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    session = _get_scoped_session(db, session_id, actor)
    db.query(ChatMessage).filter(ChatMessage.session_id == session_id).delete(synchronize_session=False)
    db.delete(session)
    db.commit()
    return {"deleted": session_id}


@router.delete("/sessions/trash/clear")
def clear_trash(guest_id: str = "", db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """一键清空会话回收站（含其消息）。"""
    query = db.query(ChatSession).filter(ChatSession.deleted_at.is_not(None))
    if not _can_view_all_sessions(actor, guest_id):
        owners = _owner_candidates(actor, guest_id)
        query = query.filter(ChatSession.guest_id.in_(owners)) if owners else query.filter(ChatSession.id < 0)
    rows = query.all()
    for row in rows:
        db.query(ChatMessage).filter(ChatMessage.session_id == row.id).delete(synchronize_session=False)
        db.delete(row)
    db.commit()
    return {"cleared": len(rows)}


@router.post("/sessions/{session_id}/share")
def share_session(session_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """生成（或复用）一个公开分享链接，让整个会话对所有人可见（只读）。"""
    import secrets

    session = _get_scoped_session(db, session_id, actor)
    if session.deleted_at:
        raise HTTPException(status_code=404, detail="session not found")
    if not session.share_token:
        session.share_token = secrets.token_urlsafe(16)
        session.shared_at = datetime.now()
        db.commit()
    return {"share_token": session.share_token, "shared_at": session.shared_at, "url": f"/share/session/{session.share_token}"}


@router.delete("/sessions/{session_id}/share")
def unshare_session(session_id: int, db: Session = Depends(get_db), actor: dict = Depends(authenticated_actor)):
    """取消分享：清空 token，旧链接立即失效。"""
    session = _get_scoped_session(db, session_id, actor)
    session.share_token = None
    session.shared_at = None
    db.commit()
    return {"shared": False}


@router.get("/shared/{token}")
def get_shared_session(token: str, db: Session = Depends(get_db)):
    """公开只读地读取被分享的会话（无需登录）。"""
    session = db.query(ChatSession).filter(ChatSession.share_token == token).first()
    if not session or session.deleted_at is not None:
        raise HTTPException(status_code=404, detail="分享链接不存在或已失效")
    messages = (
        db.query(ChatMessage)
        .filter(ChatMessage.session_id == session.id, ChatMessage.role.in_(("user", "assistant")))
        .order_by(ChatMessage.created_at.asc())
        .all()
    )
    return {
        "title": session.title,
        "shared_at": session.shared_at,
        "messages": [
            {"role": m.role, "content": m.content or "", "reasoning": m.reasoning or "", "created_at": m.created_at}
            for m in messages
        ],
    }
