# API 密钥加密配置与安全机制

TourForge 支持管理员在后台界面直接配置大模型、地图与对象存储密钥，同时确保密钥全链路安全不泄露。

## 安全保护机制

1. **落库认证加密**：所有敏感密钥在写入数据库前，均通过 `backend/app/core/crypto.py` 使用基于 `APP_SECRET` 派生的 SHA256-CTR + HMAC-SHA256（Encrypt-then-MAC，`enc:v1:...` 格式）加密存储。
2. **接口绝不下发明文**：`GET /api/admin/secrets` 仅返回配置状态（`db` / `env` / `none`）与脱敏掩码（如 `sk-a****9f21`）。
3. **修改即刻热生效**：保存密钥后自动刷新内存配置，无需重启后端服务。
4. **操作审计留痕**：每次修改都会写入 `operation_audit_logs`，仅记录修改的字段名，严禁记录密钥值。

## 如何新增可在线配置的密钥项

1. 在 `backend/app/services/secret_config_service.py` 的 `CONFIG_SPECS` 列表中追加一条 `ConfigFieldSpec`。
2. 在 `backend/app/core/config.py` 的 `Settings` 中添加对应字段。
3. 管理端「系统设置」界面会自动渲染该配置项并享有加密、脱敏与热生效能力，无需改动前端代码。
