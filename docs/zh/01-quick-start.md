# 快速开始

3 分钟内即可在本地启动 **TourForge（智游工坊）**。

## 方式一：Docker Compose 一键启动（推荐）

```bash
cp .env.example .env
# 编辑 .env，修改 APP_SECRET 与数据库密码
docker compose up --build -d
```

- **前端地址**：`http://localhost:5174`
- **后端 API 文档**：`http://localhost:8000/docs`
- **默认管理员**：`admin` / `admin@2026`（首次登录后请立即修改密码）

> **提示**：启动前**无需**在 `.env` 中填入大模型或高德 API Key。启动后登录管理端，在 **系统设置 → API 密钥与外部服务配置** 中即可在线加密配置并热生效。

## 方式二：本地源码开发

### 环境要求
- Python 3.10+
- Node.js 18+
- MySQL 8.0+（本地快速体验也支持 SQLite）

### 1. 启动后端
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8012 --reload
```

### 2. 启动前端
```bash
cd frontend
npm install
npm run dev
```

浏览器打开 `http://localhost:5174`，Vite 会自动将 `/api` 与 `/uploads` 代理至 `127.0.0.1:8012`。
