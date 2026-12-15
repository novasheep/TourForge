<p align="center">
  <img src="docs/assets/logo-wordmark.png" width="320" alt="TourForge" />
</p>

<p align="center">
  <em>Explore. Orchestrate. Travel.</em>
</p>

<p align="center">
  A lightweight open-source AI travel planning, 3D VR cloud tour &amp; visual workflow platform — zero Dify dependency.
</p>

<p align="center">
  <a href="https://novasheep.github.io/TourForge/"><img src="https://img.shields.io/badge/DOCS-VISIT-42b983?style=flat-square" alt="Docs" /></a>
  <a href="https://github.com/novasheep/TourForge"><img src="https://img.shields.io/github/stars/novasheep/TourForge?style=flat-square&color=10b981" alt="Stars" /></a>
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/FastAPI-0.115+-009688?style=flat-square" alt="FastAPI" />
  <img src="https://img.shields.io/badge/License-Apache_2.0-f59e0b?style=flat-square" alt="License" />
</p>

<p align="center">
  <a href="./README.zh-CN.md">🇨🇳 中文</a> ·
  <a href="https://novasheep.github.io/TourForge/">📖 Online Docs</a> ·
  <a href="docs/en/01-quick-start.md">Quick Start</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="SECURITY.md">Security</a>
</p>

---

## ✨ Key Features

- **Built-in Visual AI Workflow Studio (Zero Dify Dependency)**: A native DAG workflow engine inside FastAPI paired with a React Flow visual studio in the Admin Console. Drag and connect `Start`, `Knowledge (RAG)`, `LLM`, `Condition`, `Template`, and `End` nodes, test-run with per-node latency traces, and publish versioned workflows — no heavy external Dify containers required.
- **Encrypted Runtime API Key Config Center**: Configure OpenAI-compatible / DeepSeek, Spark Lite, Amap, and MinIO credentials directly from the Admin UI. All secrets are encrypted at rest using `APP_SECRET`-derived authenticated encryption (SHA256-CTR + HMAC-SHA256), never exposed in plaintext by any API, hot-reloaded without restarting, and tracked in audit logs.
- **AI Companion & Multi-Constraint Itinerary Engine**: Real-time SSE streaming chat, destination disambiguation, custom multi-constraint itinerary optimization, editable structured itineraries, and version history.
- **Dual-Channel Map Integration**: Interactive in-app maps (Amap JS API 2.0 with cached real road polylines) + one-click personal navigation maps via Amap MCP Server.
- **Automatic i18n (English / Chinese)**: Automatically detects the user's OS/browser locale and provides an instant one-click language switcher.
- **Multi-Workspace RBAC**: Dedicated workspaces for **Tourists**, **Merchants** (strict tenant isolation), and **Administrators** (workflows, knowledge base, content moderation, algorithm lab, and audit logs).

---

## 🖼️ Screenshots

| Tourist Portal (Auto EN/ZH) | Built-in AI Workflow Studio |
| :---: | :---: |
| ![Portal Home](docs/assets/screenshots/home.jpg) | ![Workflow Studio](docs/assets/screenshots/workflow-studio.jpg) |

| Local RAG Knowledge Base | Encrypted API Key Config Center |
| :---: | :---: |
| ![Knowledge Base](docs/assets/screenshots/knowledge-base.png) | ![Secret Config](docs/assets/screenshots/settings-secrets.jpg) |

| AI Travel Companion (Bilingual) | Interactive Amap Travel Map |
| :---: | :---: |
| ![AI Companion](docs/assets/screenshots/ai-companion.jpg) | ![Travel Map](docs/assets/screenshots/travel-map.jpg) |

| User Center & Profile | Chat Memory & Travel Profile |
| :---: | :---: |
| ![User Profile](docs/assets/screenshots/user-profile.png) | ![Chat Memory](docs/assets/screenshots/chat-memory.png) |

---

## 🏗️ Architecture

```text
┌────────────────────────────────────────────────────────────────────┐
│  Frontend (React 19 + TypeScript + Vite + shadcn/ui + React Flow)  │
│  Tourist Portal  │  Merchant Workspace  │  Admin & Workflow Studio │
└─────────────────────────────────┬──────────────────────────────────┘
                                  │  /api (Bearer Token + SSE)
┌─────────────────────────────────▼──────────────────────────────────┐
│  Backend (FastAPI + SQLAlchemy 2.0 + Pydantic v2)                  │
│  · Native DAG Workflow Engine + Local Knowledge RAG                │
│  · Encrypted Secret Config Center (Hot-Reload + Audit Log)         │
│  · Multi-Constraint Itinerary Planner + Geo Trust Verification     │
│  · RBAC Authorization & Merchant Isolation                         │
└───────┬─────────────────────┬─────────────────────┬────────────────┘
        │                     │                     │
  ┌─────▼─────┐       ┌───────▼────────┐     ┌──────▼───────┐
  │  MySQL 8  │       │ OpenAI-Compat  │     │  Map & MCP   │
  │ (Primary) │       │ DeepSeek/Spark │     │  (Amap API)  │
  └───────────┘       └────────────────┘     └──────────────┘
```

---

## 📁 Project Structure

```text
TourForge/
├── backend/                # FastAPI backend service
│   ├── app/
│   │   ├── api/            # REST & SSE routes (workflows, admin, agent, etc.)
│   │   ├── agents/         # Multi-turn planning orchestrator
│   │   ├── core/           # Config, DB, Auth, authenticated crypto
│   │   ├── models/         # SQLAlchemy 2.0 ORM models
│   │   └── services/       # Workflow engine, secret config, planner, RAG, map
│   └── tests/              # Automated tests
├── frontend/               # React 19 + TypeScript + Vite frontend
│   └── src/
│       ├── components/     # UI kit, secret config panel, language toggle
│       ├── pages/          # Tourist / Merchant / Admin (incl. Workflow Studio)
│       └── lib/            # API client, Auth, auto-detect i18n
├── database/               # Authoritative schema (schema.sql)
├── deploy/                 # Production deployment configs
├── docker/                 # Docker helper configs
├── docs/                   # Architecture & secondary development docs
├── scripts/                # Local dev helper scripts
├── docker-compose.yml      # One-click Docker deployment
├── .env.example            # Environment variable template
├── CONTRIBUTING.md         # Contribution & secondary dev guide
├── SECURITY.md             # Security policy & secret handling
└── LICENSE                 # Apache-2.0 License
```

---

## 🚀 Quick Start

### Option 1: Docker Compose (Recommended)

```bash
cp .env.example .env
# Update APP_SECRET and database passwords in .env
# (LLM & Map API keys can be configured securely via the Admin UI after startup)
docker compose up --build -d
```

- Frontend: `http://localhost:5174`
- Backend API Docs: `http://localhost:8000/docs`
- Default Admin: `admin` / `admin@2026` (change immediately after first login)

### Option 2: Local Development

```bash
# 1. Backend (Python 3.10+)
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8012 --reload

# 2. Frontend (Node.js 18+)
cd frontend
npm install
npm run dev
```

---

## 📚 Documentation

- [Quick Start](docs/en/01-quick-start.md)
- [System Architecture](docs/en/02-architecture.md)
- [Built-in AI Workflow Studio](docs/en/03-workflow-studio.md)
- [API Keys & Security Model](docs/en/04-api-keys-security.md)
- [Secondary Development Guide](docs/en/05-development.md)
- [Production Deployment](docs/en/06-deployment.md)
- [Contributing Guide](CONTRIBUTING.md) | [Security Policy](SECURITY.md)

---

## ⭐ Star History

<a href="https://www.star-history.com/#novasheep/TourForge&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=novasheep/TourForge&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=novasheep/TourForge&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=novasheep/TourForge&type=Date" />
 </picture>
</a>

---

## 📄 License

Released under the [Apache License 2.0](LICENSE).
