import base64
import hashlib
import hmac
import json
import time
from typing import Optional

from fastapi import Header, HTTPException

from app.core.config import get_settings


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("utf-8").rstrip("=")


def _unb64(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_token(
    username: str,
    role: str,
    name: str,
    merchant_id: Optional[int] = None,
    user_id: Optional[int] = None,
    roles: Optional[list[str]] = None,
    permissions: Optional[list[str]] = None,
    merchant_ids: Optional[list[int]] = None,
    expires_in: int = 60 * 60 * 12,
) -> str:
    settings = get_settings()
    payload = {
        "sub": username,
        "role": role,
        "roles": roles or [role],
        "permissions": permissions or [],
        "name": name,
        "exp": int(time.time()) + expires_in,
    }
    if user_id is not None:
        payload["user_id"] = user_id
    if merchant_id is not None:
        payload["merchant_id"] = merchant_id
    if merchant_ids:
        payload["merchant_ids"] = merchant_ids
    payload_raw = _b64(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    signature = hmac.new(settings.app_secret.encode("utf-8"), payload_raw.encode("utf-8"), hashlib.sha256).digest()
    return f"{payload_raw}.{_b64(signature)}"


def decode_token(token: str) -> dict:
    settings = get_settings()
    try:
        payload_raw, signature_raw = token.split(".", 1)
        expected = hmac.new(settings.app_secret.encode("utf-8"), payload_raw.encode("utf-8"), hashlib.sha256).digest()
        if not hmac.compare_digest(_unb64(signature_raw), expected):
            raise ValueError("bad signature")
        payload = json.loads(_unb64(payload_raw))
        if payload.get("exp", 0) < int(time.time()):
            raise ValueError("expired token")
        return payload
    except Exception as exc:
        raise HTTPException(status_code=401, detail="invalid token") from exc


def current_actor(
    authorization: Optional[str] = Header(default=None),
) -> dict:
    if authorization and authorization.startswith("Bearer "):
        payload = decode_token(authorization.removeprefix("Bearer ").strip())
        return {
            "role": payload.get("role", ""),
            "roles": payload.get("roles") or ([payload.get("role")] if payload.get("role") else []),
            "permissions": payload.get("permissions") or [],
            "username": payload.get("sub", ""),
            "name": payload.get("name", ""),
            "user_id": payload.get("user_id"),
            "merchant_id": payload.get("merchant_id"),
            "merchant_ids": payload.get("merchant_ids") or ([payload.get("merchant_id")] if payload.get("merchant_id") else []),
        }
    return {"role": "", "roles": [], "permissions": [], "username": "", "name": "", "user_id": None, "merchant_id": None, "merchant_ids": []}


def current_role(authorization: Optional[str] = Header(default=None)) -> str:
    return current_actor(authorization=authorization)["role"]


def require_roles(*roles: str):
    def dependency(
        authorization: Optional[str] = Header(default=None),
    ):
        actor = current_actor(authorization=authorization)
        if not set(actor.get("roles") or []).intersection(roles):
            raise HTTPException(status_code=403, detail=f"required role: {', '.join(roles)}")
        return actor

    return dependency


def require_permissions(*permissions: str):
    def dependency(authorization: Optional[str] = Header(default=None)):
        actor = current_actor(authorization=authorization)
        if "admin" in (actor.get("roles") or []):
            return actor
        granted = set(actor.get("permissions") or [])
        if not set(permissions).issubset(granted):
            raise HTTPException(status_code=403, detail=f"required permission: {', '.join(permissions)}")
        return actor

    return dependency

