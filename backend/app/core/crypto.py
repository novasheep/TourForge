"""Lightweight authenticated symmetric encryption for storing API keys in DB.

Uses Python standard library only (HMAC-SHA256 + SHA256-CTR Encrypt-then-MAC)
so the project stays lightweight with zero native crypto build dependencies.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets


PREFIX = "enc:v1:"


def _derive_keys(app_secret: str) -> tuple[bytes, bytes]:
    raw = (app_secret or "tourforge-default-secret").encode("utf-8")
    enc_key = hashlib.sha256(b"tourforge:enc:v1:" + raw).digest()
    mac_key = hashlib.sha256(b"tourforge:mac:v1:" + raw).digest()
    return enc_key, mac_key


def _keystream(enc_key: bytes, nonce: bytes, length: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < length:
        block = hashlib.sha256(enc_key + nonce + counter.to_bytes(4, "big")).digest()
        out.extend(block)
        counter += 1
    return bytes(out[:length])


def encrypt_secret(plaintext: str, app_secret: str) -> str:
    if not plaintext:
        return ""
    enc_key, mac_key = _derive_keys(app_secret)
    nonce = secrets.token_bytes(16)
    data = plaintext.encode("utf-8")
    stream = _keystream(enc_key, nonce, len(data))
    ciphertext = bytes(a ^ b for a, b in zip(data, stream))
    tag = hmac.new(mac_key, b"v1" + nonce + ciphertext, hashlib.sha256).digest()
    token = base64.urlsafe_b64encode(nonce + tag + ciphertext).decode("ascii")
    return f"{PREFIX}{token}"


def decrypt_secret(token: str, app_secret: str) -> str:
    if not token:
        return ""
    if not token.startswith(PREFIX):
        return token
    raw = base64.urlsafe_b64decode(token[len(PREFIX) :].encode("ascii"))
    if len(raw) < 48:
        raise ValueError("Invalid encrypted secret payload")
    nonce, tag, ciphertext = raw[:16], raw[16:48], raw[48:]
    enc_key, mac_key = _derive_keys(app_secret)
    expected = hmac.new(mac_key, b"v1" + nonce + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected):
        raise ValueError("Secret integrity check failed (APP_SECRET mismatch or corrupted data)")
    stream = _keystream(enc_key, nonce, len(ciphertext))
    return bytes(a ^ b for a, b in zip(ciphertext, stream)).decode("utf-8")


def mask_secret(value: str) -> str:
    v = (value or "").strip()
    if not v:
        return ""
    if len(v) <= 8:
        return "****"
    return f"{v[:4]}****{v[-4:]}"
