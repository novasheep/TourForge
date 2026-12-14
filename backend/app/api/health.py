from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.models import SystemSetting
from app.services.storage_service import StorageService

router = APIRouter(tags=["health"])


@router.get("/health")
def health():
    return {"status": "ok", "service": "xiangjian-gongsheng"}


def _setting_value(db: Session, key: str, default: str = "") -> str:
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    return row.value if row and row.value is not None else default


def _setting_bool(db: Session, key: str, default: bool) -> bool:
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if row is None:
        return default
    return str(row.value).strip().lower() in {"1", "true", "yes", "on", "是"}


@router.get("/site-config")
def site_config(db: Session = Depends(get_db)):
    """公开站点配置（无需登录）：供前端展示平台名称、副标题与 AI 开关状态，管理端改动即全局生效。"""
    return {
        "site_name": _setting_value(db, "site_name", "乡见·共生"),
        "site_subtitle": _setting_value(db, "site_subtitle", "乡村旅行与文化体验"),
        "home_featured_village_id": _setting_value(db, "home_featured_village_id", ""),
        "ai_generate_enabled": _setting_bool(db, "ai_generate_enabled", True),
        "ai_knowledge_write_enabled": _setting_bool(db, "ai_knowledge_write_enabled", True),
        "ai_itinerary_stop_write_enabled": _setting_bool(db, "ai_itinerary_stop_write_enabled", True),
        "ai_village_detail_buttons_enabled": _setting_bool(db, "ai_village_detail_buttons_enabled", True),
        "ai_experiment_conclusion_button": _setting_bool(db, "ai_experiment_conclusion_button", True),
    }


def _setting_bool(db, key: str, default: bool) -> bool:
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if row is None:
        return default
    return str(row.value).strip().lower() in {"1", "true", "yes", "on", "是"}


@router.get("/health/config")
def health_config(db: Session = Depends(get_db)):
    settings = get_settings()
    database_url = settings.database_url
    db.execute(text("SELECT 1"))
    # 对象存储以「实际能否连通」为准，避免已配置但未启动时误报为可用
    active_backend = StorageService().active_backend() if settings.minio_endpoint else "local"
    ai_generate_enabled = _setting_bool(db, "ai_generate_enabled", True)
    return {
        "status": "ok",
        "database": "mysql" if database_url.startswith("mysql") else "sqlite",
        "database_url_configured": bool(database_url),
        "dify_configured": bool(settings.dify_base_url and (settings.dify_chatflow_api_key or settings.dify_workflow_api_key)),
        "amap_mcp_configured": bool(settings.amap_mcp_url and settings.amap_api_key),
        "deepseek_configured": bool(settings.deepseek_api_key),
        "minio_configured": bool(settings.minio_endpoint),
        "storage_backend": active_backend,
        "ai_generate_enabled": ai_generate_enabled,
    }

