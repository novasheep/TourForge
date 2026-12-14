# Production Deployment

## Recommended Docker Stack

```bash
cp .env.example .env
```

Before running `docker compose up --build -d`, make sure to update these production values in `.env`:

| Variable | Description |
|---|---|
| `APP_ENV` | Set to `prod` |
| `APP_SECRET` | Strong random string (32+ chars) used for JWT signing & secret encryption |
| `DATABASE_URL` | MySQL 8 connection string |
| `BOOTSTRAP_ADMIN_PASSWORD` | Strong initial admin password |

## Reverse Proxy (Nginx)

- Proxy `/api` and `/uploads` to the backend container (`backend:8000`).
- Disable response buffering (`proxy_buffering off;`) on `/api/agent/chat/stream` so SSE streaming works smoothly.
- Serve the built frontend static files (or proxy to `frontend:80`).
