# 生产部署指南

## Docker Compose 一键部署

```bash
cp .env.example .env
```

执行 `docker compose up --build -d` 前，请务必修改 `.env` 中的以下生产参数：

| 环境变量 | 说明 |
|---|---|
| `APP_ENV` | 设为 `prod` |
| `APP_SECRET` | 32 位以上随机高强度密钥（用于 JWT 签发与数据库 API Key 加密） |
| `DATABASE_URL` | MySQL 8 连接字符串 |
| `BOOTSTRAP_ADMIN_PASSWORD` | 高强度初始管理员密码 |

## 反向代理（Nginx）建议

- 将 `/api` 与 `/uploads` 反向代理至后端容器（`backend:8000`）。
- 针对 `/api/agent/chat/stream` 关闭代理缓冲（`proxy_buffering off;`），确保 SSE 流式输出实时推送。
- 静态托管前端构建产物（或代理至 `frontend:80`）。
