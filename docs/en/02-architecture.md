# System Architecture

TourForge is a lightweight, full-stack open-source platform designed for AI travel planning, visual workflow orchestration, and destination communities.

## High-Level Diagram

```text
Frontend (React 19 + TypeScript + Vite + shadcn/ui + React Flow)
   │  Bearer Token + SSE Streaming
   ▼
Backend (FastAPI + SQLAlchemy 2.0 + Pydantic v2)
   ├── Native DAG Workflow Engine (WorkflowEngine)
   ├── Local Cultural RAG Service (RagService)
   ├── Encrypted Secret Config Center (SecretConfigService)
   ├── Multi-Constraint Itinerary Planner (PlanningService)
   └── RBAC & Merchant Isolation Middleware
   │
   ├── MySQL 8 (Authoritative Business Database)
   ├── OpenAI-Compatible LLMs (DeepSeek / Spark / Custom)
   └── Map & MCP Services (Amap JS API 2.0 + Amap MCP Server)
```

## Core Design Principles

1. **Zero External Workflow Bloat**: Replaces heavy external Dify Docker stacks with a native, visual-editable DAG engine inside FastAPI.
2. **MySQL as Single Source of Truth**: Users, RBAC roles, destinations, itineraries, workflows, and encrypted runtime secrets live cleanly in MySQL.
3. **Structured Itineraries**: Trips are stored as structured, versioned records (`itineraries`, `itinerary_items`, `itinerary_versions`) rather than raw Markdown blobs.
4. **Strict Role Separation**: Three formal roles — `user`, `merchant` (strictly isolated to own resources), and `admin`.
