# Quick Start

Get **TourForge** running locally in under 3 minutes.

## Option 1: Docker Compose (Recommended)

```bash
cp .env.example .env
# Edit .env to set APP_SECRET and database passwords
docker compose up --build -d
```

- **Frontend**: `http://localhost:5174`
- **Backend API Docs**: `http://localhost:8000/docs`
- **Default Admin**: `admin` / `admin@2026` (please change immediately after first login)

> **Tip**: You do **not** need to put LLM or Map API keys into `.env` before starting. Log in as admin and configure them securely in **System Settings → API Keys & Provider Configuration**.

## Option 2: Local Source Development

### Prerequisites
- Python 3.10+
- Node.js 18+
- MySQL 8.0+ (or SQLite for quick local prototyping)

### 1. Start Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8012 --reload
```

### 2. Start Frontend
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5174` in your browser. Vite automatically proxies `/api` and `/uploads` to `127.0.0.1:8012`.
