<p align="center">
  <img src="docs/assets/logo-wordmark.png" width="320" alt="TourForge" />
</p>

<p align="center">
  <em>探索 · 编排 · 智游。</em>
</p>

<p align="center">
  轻量级开源 AI 智能旅行规划、3D VR 云游与可视化工作流编排平台 —— 零外部 Dify 依赖。
</p>

<p align="center">
  <a href="https://novasheep.github.io/TourForge/"><img src="https://img.shields.io/badge/在线文档-立即查看-42b983?style=flat-square" alt="Docs" /></a>
  <a href="https://github.com/novasheep/TourForge"><img src="https://img.shields.io/github/stars/novasheep/TourForge?style=flat-square&color=10b981" alt="Stars" /></a>
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/FastAPI-0.115+-009688?style=flat-square" alt="FastAPI" />
  <img src="https://img.shields.io/badge/License-Apache_2.0-f59e0b?style=flat-square" alt="License" />
</p>

<p align="center">
  <a href="./README.md">🌐 English</a> ·
  <a href="https://novasheep.github.io/TourForge/">📖 在线文档</a> ·
  <a href="docs/zh/01-quick-start.md">快速开始</a> ·
  <a href="CONTRIBUTING.md">贡献指南</a> ·
  <a href="SECURITY.md">安全策略</a>
</p>

---

## ✨ 核心特性

- **内置可视化 AI 工作流引擎（零 Dify 依赖）**：在 FastAPI 后端原生实现轻量级 DAG 工作流引擎，管理端内置基于 React Flow 的可视化编排画布，支持 `开始 / 知识检索 / LLM 大模型 / 条件分支 / 模板转换 / 结束` 节点拖拽、连线、在线试运行（逐节点耗时与输出追踪）与版本发布。
- **在线加密 API 密钥配置中心**：管理员可在「系统设置」界面直接配置 DeepSeek / OpenAI 兼容接口、讯飞星火、高德地图、MinIO 等密钥；服务端基于 `APP_SECRET` 对称认证加密落库，接口永不下发明文，修改即刻热生效并写入审计日志。
- **AI 旅伴与多约束行程规划**：支持 SSE 真实流式对话、目的地消歧、自研多约束行程优化引擎、可编辑结构化行程与版本管理。
- **双链路高德地图集成**：站内交互地图（高德 JS API 2.0 + 真实道路 polyline 缓存）+ 专属旅行地图（高德 MCP Server 一键唤端导航）。
- **国际化自动适配（中/英双语）**：根据用户系统/浏览器语言环境自动切换中文或英文界面，并支持顶部一键手动切换。
- **三端独立工作空间 & RBAC 权限**：游客端、经营者端（商户数据严格隔离）、系统管理端（工作流编排、知识库、内容审核、算法实验台、审计日志）。

---

## 🖼️ 系统界面预览

| 游客端首页（中英双语自动适配） | 内置 AI 工作流编排画布（零 Dify） |
| :---: | :---: |
| ![游客端首页](docs/assets/screenshots/home.jpg) | ![AI 工作流编排](docs/assets/screenshots/workflow-studio.jpg) |

| 本地 RAG 知识库与切分策略 | 在线加密 API 密钥配置中心 |
| :---: | :---: |
| ![本地知识库](docs/assets/screenshots/knowledge-base.png) | ![密钥配置中心](docs/assets/screenshots/settings-secrets.jpg) |

| AI 旅伴智能规划（双语自适应） | 一键生成专属行程地图 |
| :---: | :---: |
| ![AI 旅伴](docs/assets/screenshots/ai-companion.jpg) | ![专属行程地图](docs/assets/screenshots/travel-map.jpg) |

| 个人中心与行程资产 | 会话记忆与旅行画像管理 |
| :---: | :---: |
| ![个人中心](docs/assets/screenshots/user-profile.png) | ![会话记忆](docs/assets/screenshots/chat-memory.png) |

---

## 🚀 快速开始

### 方式一：Docker Compose 一键启动（推荐）

```bash
cp .env.example .env
# 修改 .env 中的 APP_SECRET 与数据库密码（其他 API Key 可在启动后通过管理端界面在线加密配置）
docker compose up --build -d
```

- 前端界面：`http://localhost:5174`
- 后端 API 文档：`http://localhost:8000/docs`
- 默认管理员账号：`admin` / `admin@2026`（首次登录后请立即修改密码）

### 方式二：本地源码开发

```bash
# 1. 启动后端（Python 3.10+）
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8012 --reload

# 2. 启动前端（Node.js 18+）
cd frontend
npm install
npm run dev
```

---

## 📚 文档导航

- [快速开始](docs/zh/01-quick-start.md)
- [系统架构](docs/zh/02-architecture.md)
- [内置 AI 工作流编排](docs/zh/03-workflow-studio.md)
- [API 密钥与安全机制](docs/zh/04-api-keys-security.md)
- [二次开发指南](docs/zh/05-development.md)
- [生产部署指南](docs/zh/06-deployment.md)
- [贡献指南](CONTRIBUTING.md) | [安全策略](SECURITY.md)

---

## ⭐ Star 趋势

<a href="https://www.star-history.com/#novasheep/TourForge&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=novasheep/TourForge&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=novasheep/TourForge&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=novasheep/TourForge&type=Date" />
 </picture>
</a>

---

## 📄 开源协议

本项目基于 [Apache License 2.0](LICENSE) 开源，欢迎个人学习、社区共建与企业级二次开发。
