"""高德 Web 服务结果的持久缓存：命中即不再请求高德 API。

坐标/POI 类结果长期有效；天气类按 TTL 过期（默认 6 小时）。
缓存用短生命周期 Session，避免污染调用方事务。
"""

import hashlib
import json
from datetime import datetime, timedelta
from typing import Any, Callable, Awaitable, Optional

from app.core.database import SessionLocal
from app.models import AmapCache


def _cache_key(op: str, params: dict) -> str:
    raw = op + "|" + json.dumps(params, ensure_ascii=False, sort_keys=True)
    return hashlib.md5(raw.encode("utf-8")).hexdigest()


async def cached_call(op: str, params: dict, fetcher: Callable[[], Awaitable[Any]], ttl_seconds: Optional[int] = None) -> Any:
    """按 (op, params) 读写缓存；未命中则调用 fetcher 并写回。

    ttl_seconds=None 表示长期有效；返回 None 的结果不写缓存（避免把失败固化成缓存）。
    """
    key = _cache_key(op, params)
    db = SessionLocal()
    try:
        row = db.query(AmapCache).filter(AmapCache.key == key).first()
        if row and row.value not in (None, {}):
            if ttl_seconds is None or (row.created_at and datetime.now() - row.created_at < timedelta(seconds=ttl_seconds)):
                val = row.value
                # 标量结果写入时包成 {"v": ...}，读时解包
                return val.get("v") if isinstance(val, dict) and set(val.keys()) == {"v"} else val
    except Exception:
        pass
    finally:
        db.close()

    result = await fetcher()
    if result in (None, {}, []):
        return result
    db = SessionLocal()
    try:
        row = db.query(AmapCache).filter(AmapCache.key == key).first()
        if row is None:
            row = AmapCache(key=key)
            db.add(row)
        row.value = result if isinstance(result, (dict, list)) else {"v": result}
        row.created_at = datetime.now()
        db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()
    return result