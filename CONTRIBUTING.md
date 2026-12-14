# 贡献与二次开发指南 (Contributing Guide)

欢迎参与 **TourForge（智游工坊）** 的共建与二次开发！

## 开发流程

1. Fork 本仓库并创建特性分支：`git checkout -b feat/your-feature`
2. 阅读 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 了解架构约定与扩展方式
3. 编写代码并补充必要的单元测试（后端 `pytest`，前端 `npm run build`）
4. 确保未提交任何 `.env`、真实 API Key 或本地测试数据
5. 提交 Pull Request，清晰描述改动背景、方案与验证结果

## 代码规范

- **后端**：Python 3.10+，FastAPI + SQLAlchemy 2.0 + Pydantic v2；所有管理端/敏感接口必须通过 `require_roles` 或 `require_permissions` 强制校验。
- **前端**：React 19 + TypeScript + Tailwind v4 + shadcn/ui；禁止在前端代码中硬编码任何服务端密钥。
- **数据库**：新增表或列须同步更新 `database/schema.sql`。
- **提交信息**：推荐使用 Conventional Commits（`feat:` / `fix:` / `docs:` / `refactor:`）。
