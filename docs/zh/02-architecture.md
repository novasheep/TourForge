# 系统架构

TourForge 是一个面向 AI 旅行规划、可视化工作流编排与文旅社区的轻量级全栈开源平台。

## 总体架构

```text
前端 (React 19 + TypeScript + Vite + shadcn/ui + React Flow)
   │  Bearer Token + SSE 流式
   ▼
后端 (FastAPI + SQLAlchemy 2.0 + Pydantic v2)
   ├── 原生 DAG 工作流引擎 (WorkflowEngine)
   ├── 本地文化知识库检索 (RagService)
   ├── 加密密钥配置中心 (SecretConfigService)
   ├── 多约束行程规划引擎 (PlanningService)
   └── RBAC 权限校验与商户隔离中间件
   │
   ├── MySQL 8（权威业务数据库）
   ├── OpenAI 兼容大模型（DeepSeek / 讯飞星火 / 自定义）
   └── 地图与 MCP 服务（高德 JS API 2.0 + 高德 MCP Server）
```

## 核心设计原则

1. **零重型外部编排依赖**：在 FastAPI 内部原生实现可视化 DAG 工作流引擎，彻底摆脱外部 Dify 容器栈。
2. **MySQL 作为唯一业务事实源**：用户、RBAC 权限、目的地、行程、工作流与加密运行密钥统一由 MySQL 管理。
3. **结构化与版本化行程**：行程以结构化记录（`itineraries`、`itinerary_items`、`itinerary_versions`）持久化，支持编辑、重规划与地图联动。
4. **严格角色隔离**：`user`（普通用户）、`merchant`（经营者，严格隔离自有商户数据）、`admin`（系统管理员）。
