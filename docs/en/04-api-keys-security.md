# API Keys & Security Model

TourForge allows administrators to configure external API keys (LLM, Map, Object Storage) directly in the Admin UI without leaking secrets.

## How Secrets Are Protected

1. **Authenticated Encryption at Rest**: All secret fields are encrypted using `APP_SECRET`-derived SHA256-CTR + HMAC-SHA256 (Encrypt-then-MAC, versioned `enc:v1:...` format) in `backend/app/core/crypto.py` before being written to the database.
2. **Never Returned in Plaintext**: `GET /api/admin/secrets` only returns configuration status (`db` / `env` / `none`) and masked previews (e.g., `sk-a****9f21`).
3. **Hot Reload Without Restart**: Saving a key immediately refreshes the in-memory runtime settings.
4. **Audit Logging**: Every update writes an entry to `operation_audit_logs` recording **only the modified key names**, never the values.

## Adding a New Configurable Secret

1. Add a `ConfigFieldSpec` entry in `backend/app/services/secret_config_service.py`.
2. Add the corresponding attribute to `Settings` in `backend/app/core/config.py`.
3. The Admin UI automatically renders the field with encryption, masking, and hot-reload support — no frontend edits required.
