# 二次开发指南

## 核心目录说明

- `backend/app/api/`：FastAPI 路由模块（新增接口后在 `main.py` 注册）。
- `backend/app/models/`：SQLAlchemy 2.0 ORM 模型（在 `main.py` 导入即可启动自动建表）。
- `backend/app/services/`：核心业务服务（工作流引擎、加密配置中心、规划引擎、地图、RAG）。
- `frontend/src/pages/`：按 `user/`、`merchant/`、`admin/` 划分的三端页面。
- `frontend/src/lib/i18n.tsx`：自动检测系统语言（中/英）与词条管理。

## 新增后端接口规范

1. 在 `backend/app/api/` 下新建路由文件。
2. 管理端与经营者端接口必须通过 `Depends(require_roles("admin"))` 或 `Depends(require_permissions("..."))` 强制鉴权。
3. 在 `backend/app/main.py` 中挂载到 `settings.api_prefix`。

## 国际化（i18n）扩展

- 在任意 React 组件中使用 `const { t, locale, toggleLocale } = useI18n()`。
- 在 `frontend/src/lib/i18n.tsx` 的 `MESSAGES.zh` 与 `MESSAGES.en` 中补充对应词条即可。

## 本地验证命令

```bash
# 前端类型检查与生产构建
cd frontend && npm run build

# 后端单元测试
cd backend && pytest
```
