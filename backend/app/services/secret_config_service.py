"""Dynamic, encrypted runtime API key & provider configuration service.

- Sensitive keys are encrypted at rest in `system_settings` (group='secret')
  using APP_SECRET-derived authenticated encryption.
- Plaintext keys are NEVER returned by API endpoints (only masked values + status).
- Values saved in DB take precedence over `.env` and hot-reload immediately.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.crypto import decrypt_secret, encrypt_secret, mask_secret
from app.models.domain import SystemSetting


@dataclass(frozen=True)
class ConfigFieldSpec:
    key: str
    env_attr: str
    label: str
    category: str
    is_secret: bool = True
    placeholder: str = ""
    hint: str = ""


CONFIG_SPECS: list[ConfigFieldSpec] = [
    # LLM - DeepSeek / OpenAI-compatible
    ConfigFieldSpec("deepseek_api_key", "deepseek_api_key", "DeepSeek / OpenAI 兼容 API Key", "llm", True, "sk-...", "用于 AI 旅伴、工作流 LLM 节点与攻略生成"),
    ConfigFieldSpec("deepseek_base_url", "deepseek_base_url", "LLM 接口地址 (Base URL)", "llm", False, "https://api.deepseek.com", "支持任何 OpenAI 兼容接口（DeepSeek / OpenAI / 通义 / Ollama 等）"),
    ConfigFieldSpec("deepseek_model", "deepseek_model", "默认对话模型", "llm", False, "deepseek-chat", "如 deepseek-chat、deepseek-reasoner、gpt-4o-mini"),
    # LLM - Spark Lite
    ConfigFieldSpec("spark_api_key", "spark_api_key", "讯飞星火 API Key", "spark", True, "APIKey:APISecret 或 Bearer Key", "用于短文本/景点介绍快速生成（可选）"),
    ConfigFieldSpec("spark_base_url", "spark_base_url", "讯飞星火 Base URL", "spark", False, "https://spark-api-open.xf-yun.com/v1", ""),
    ConfigFieldSpec("spark_model", "spark_model", "讯飞星火模型名", "spark", False, "lite", ""),
    # Amap
    ConfigFieldSpec("amap_api_key", "amap_api_key", "高德 Web 服务 Key", "map", True, "", "用于地理编码、POI 搜索、路径规划与天气查询"),
    ConfigFieldSpec("amap_mcp_url", "amap_mcp_url", "高德 MCP Server 地址", "map", False, "https://mcp.amap.com/mcp", "用于生成高德专属旅行地图"),
    ConfigFieldSpec("js_api_key", "js_api_key", "高德 JS API Key", "map", False, "", "用于站内交互地图渲染（需在高德控制台配置域名白名单）"),
    ConfigFieldSpec("js_api_secret", "js_api_secret", "高德 JS API 安全密钥", "map", True, "", "仅存后端，用于站内地图安全代理"),
    # Storage - MinIO
    ConfigFieldSpec("minio_endpoint", "minio_endpoint", "MinIO Endpoint", "storage", False, "http://127.0.0.1:9000", "留空时自动回退到本地目录存储"),
    ConfigFieldSpec("minio_access_key", "minio_access_key", "MinIO Access Key", "storage", False, "minioadmin", ""),
    ConfigFieldSpec("minio_secret_key", "minio_secret_key", "MinIO Secret Key", "storage", True, "", ""),
    ConfigFieldSpec("minio_bucket", "minio_bucket", "MinIO Bucket", "storage", False, "tourforge", ""),
    ConfigFieldSpec("minio_public_url", "minio_public_url", "MinIO 公网访问前缀", "storage", False, "", "可选，用于反向代理或 CDN 域名"),
]

SPEC_MAP: dict[str, ConfigFieldSpec] = {s.key: s for s in CONFIG_SPECS}
DB_PREFIX = "secret:"

_runtime_overrides: dict[str, str] = {}


def _db_key(key: str) -> str:
    return f"{DB_PREFIX}{key}"


def refresh_runtime_cache(db: Session) -> None:
    """Load all DB-stored runtime configs into memory and apply onto Settings."""
    settings = get_settings()
    rows = db.query(SystemSetting).filter(SystemSetting.group == "secret").all()
    new_overrides: dict[str, str] = {}
    for row in rows:
        if not row.key.startswith(DB_PREFIX):
            continue
        key = row.key[len(DB_PREFIX) :]
        spec = SPEC_MAP.get(key)
        if not spec:
            continue
        raw_val = (row.value or "").strip()
        if not raw_val:
            continue
        try:
            val = decrypt_secret(raw_val, settings.app_secret) if spec.is_secret else raw_val
        except Exception:
            continue
        if val:
            new_overrides[key] = val
    _runtime_overrides.clear()
    _runtime_overrides.update(new_overrides)
    apply_overrides_to_settings()


def apply_overrides_to_settings() -> None:
    """Apply runtime overrides onto the cached Settings instance for hot-reload."""
    settings = get_settings()
    for key, val in _runtime_overrides.items():
        spec = SPEC_MAP.get(key)
        if spec and hasattr(settings, spec.env_attr):
            setattr(settings, spec.env_attr, val)


def get_effective_value(key: str) -> tuple[str, str]:
    """Return (value, source) where source is 'db', 'env', or 'none'."""
    if key in _runtime_overrides and _runtime_overrides[key]:
        return _runtime_overrides[key], "db"
    spec = SPEC_MAP.get(key)
    if not spec:
        return "", "none"
    settings = get_settings()
    val = str(getattr(settings, spec.env_attr, "") or "").strip()
    return (val, "env") if val else ("", "none")


def list_masked_configs(db: Session) -> list[dict[str, Any]]:
    """Return safe, masked config items for Admin UI (never exposes plaintext secrets)."""
    refresh_runtime_cache(db)
    result: list[dict[str, Any]] = []
    for spec in CONFIG_SPECS:
        val, source = get_effective_value(spec.key)
        result.append(
            {
                "key": spec.key,
                "label": spec.label,
                "category": spec.category,
                "is_secret": spec.is_secret,
                "configured": bool(val),
                "source": source,
                "value": "" if spec.is_secret else val,
                "masked_value": mask_secret(val) if spec.is_secret else val,
                "placeholder": spec.placeholder,
                "hint": spec.hint,
            }
        )
    return result


def update_secret_configs(db: Session, updates: dict[str, str | None]) -> list[str]:
    """Encrypt and save updated config keys.

    - For secret fields: None or '' means keep unchanged; '__CLEAR__' deletes DB override.
    - For non-secret fields: '' deletes DB override (falls back to .env).
    Returns list of modified keys (never values) for audit logging.
    """
    settings = get_settings()
    changed_keys: list[str] = []

    for key, raw_val in updates.items():
        spec = SPEC_MAP.get(key)
        if not spec or raw_val is None:
            continue
        val = raw_val.strip()
        db_k = _db_key(key)
        row = db.query(SystemSetting).filter(SystemSetting.key == db_k).first()

        if val == "__CLEAR__" or (not spec.is_secret and val == ""):
            if row:
                db.delete(row)
                changed_keys.append(key)
            continue

        if spec.is_secret and val == "":
            # Leave existing secret untouched
            continue

        stored = encrypt_secret(val, settings.app_secret) if spec.is_secret else val
        if row:
            row.value = stored
            row.label = spec.label
            row.group = "secret"
        else:
            db.add(
                SystemSetting(
                    key=db_k,
                    value=stored,
                    label=spec.label,
                    group="secret",
                )
            )
        changed_keys.append(key)

    db.commit()
    refresh_runtime_cache(db)
    return changed_keys
