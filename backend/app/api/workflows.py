"""Admin API for TourForge's built-in visual AI Workflow Engine."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.auth import require_permissions
from app.core.database import get_db
from app.models.workflow import WorkflowDefinition, WorkflowRun
from app.services.workflow_engine import WorkflowEngine

router = APIRouter(prefix="/admin/workflows", tags=["workflows"])


class WorkflowCreate(BaseModel):
    slug: str = Field(..., min_length=2, max_length=80)
    name: str = Field(..., min_length=1, max_length=120)
    description: str = ""
    category: str = "workflow"
    graph_json: dict[str, Any] = Field(default_factory=lambda: {"nodes": [], "edges": []})


class WorkflowUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    graph_json: Optional[dict[str, Any]] = None


class WorkflowRunRequest(BaseModel):
    inputs: dict[str, Any] = Field(default_factory=dict)
    use_published: bool = False


def _serialize(wf: WorkflowDefinition, *, include_graph: bool = False) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": wf.id,
        "slug": wf.slug,
        "name": wf.name,
        "description": wf.description or "",
        "category": wf.category or "workflow",
        "status": wf.status or "draft",
        "version": wf.version or 1,
        "is_system": bool(wf.is_system),
        "node_count": len((wf.graph_json or {}).get("nodes") or []),
        "updated_at": wf.updated_at.isoformat() if wf.updated_at else None,
    }
    if include_graph:
        out["graph_json"] = wf.graph_json or {"nodes": [], "edges": []}
        out["published_graph_json"] = wf.published_graph_json
    return out


@router.get("", dependencies=[Depends(require_permissions("system:setting:manage"))])
def list_workflows(db: Session = Depends(get_db)):
    rows = db.query(WorkflowDefinition).order_by(WorkflowDefinition.is_system.desc(), WorkflowDefinition.id.asc()).all()
    return [_serialize(r) for r in rows]


@router.post("", dependencies=[Depends(require_permissions("system:setting:manage"))])
def create_workflow(payload: WorkflowCreate, db: Session = Depends(get_db)):
    slug = payload.slug.strip().lower().replace(" ", "-")
    if db.query(WorkflowDefinition).filter(WorkflowDefinition.slug == slug).first():
        raise HTTPException(status_code=400, detail=f"工作流标识 '{slug}' 已存在")
    default_graph = payload.graph_json
    if not default_graph or not default_graph.get("nodes"):
        default_graph = {
            "nodes": [
                {"id": "start", "type": "start", "position": {"x": 80, "y": 140}, "data": {"label": "开始", "nodeType": "start", "inputs": ["query"]}},
                {"id": "llm_1", "type": "llm", "position": {"x": 360, "y": 140}, "data": {"label": "LLM 对话", "nodeType": "llm", "provider": "deepseek", "temperature": 0.7, "max_tokens": 2048, "system_prompt": "你是 TourForge 智能助手。", "user_prompt": "{{start.query}}"}},
                {"id": "end", "type": "end", "position": {"x": 660, "y": 140}, "data": {"label": "结束", "nodeType": "end", "output_template": "{{llm_1.text}}"}},
            ],
            "edges": [
                {"id": "e1", "source": "start", "target": "llm_1"},
                {"id": "e2", "source": "llm_1", "target": "end"},
            ],
        }
    wf = WorkflowDefinition(
        slug=slug,
        name=payload.name.strip(),
        description=payload.description.strip(),
        category=payload.category,
        status="draft",
        version=1,
        is_system=False,
        graph_json=default_graph,
    )
    db.add(wf)
    db.commit()
    db.refresh(wf)
    return _serialize(wf, include_graph=True)


@router.get("/{workflow_id}", dependencies=[Depends(require_permissions("system:setting:manage"))])
def get_workflow(workflow_id: int, db: Session = Depends(get_db)):
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="工作流不存在")
    return _serialize(wf, include_graph=True)


@router.put("/{workflow_id}", dependencies=[Depends(require_permissions("system:setting:manage"))])
def update_workflow(workflow_id: int, payload: WorkflowUpdate, db: Session = Depends(get_db)):
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="工作流不存在")
    if payload.name is not None:
        wf.name = payload.name.strip()
    if payload.description is not None:
        wf.description = payload.description.strip()
    if payload.category is not None:
        wf.category = payload.category
    if payload.graph_json is not None:
        wf.graph_json = payload.graph_json
    wf.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(wf)
    return _serialize(wf, include_graph=True)


@router.post("/{workflow_id}/publish", dependencies=[Depends(require_permissions("system:setting:manage"))])
def publish_workflow(workflow_id: int, db: Session = Depends(get_db)):
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="工作流不存在")
    wf.published_graph_json = wf.graph_json
    wf.status = "published"
    wf.version = (wf.version or 0) + 1
    wf.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(wf)
    return _serialize(wf, include_graph=True)


@router.delete("/{workflow_id}", dependencies=[Depends(require_permissions("system:setting:manage"))])
def delete_workflow(workflow_id: int, db: Session = Depends(get_db)):
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="工作流不存在")
    if wf.is_system:
        raise HTTPException(status_code=400, detail="系统内置工作流不允许删除")
    db.delete(wf)
    db.commit()
    return {"deleted": True}


@router.post("/{workflow_id}/run", dependencies=[Depends(require_permissions("system:setting:manage"))])
async def run_workflow_endpoint(workflow_id: int, payload: WorkflowRunRequest, db: Session = Depends(get_db)):
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="工作流不存在")
    engine = WorkflowEngine(db)
    return await engine.run(wf, payload.inputs, use_published=payload.use_published, record_run=True)


@router.get("/{workflow_id}/runs", dependencies=[Depends(require_permissions("system:setting:manage"))])
def list_workflow_runs(workflow_id: int, limit: int = 15, db: Session = Depends(get_db)):
    rows = (
        db.query(WorkflowRun)
        .filter(WorkflowRun.workflow_id == workflow_id)
        .order_by(WorkflowRun.id.desc())
        .limit(min(limit, 50))
        .all()
    )
    return [
        {
            "id": r.id,
            "status": r.status,
            "inputs": r.inputs_json,
            "outputs": r.outputs_json,
            "traces": r.node_traces_json,
            "total_ms": r.total_ms,
            "error": r.error,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
