# 内置 AI 工作流编排

TourForge 在后端内置了轻量级 DAG 工作流引擎（`backend/app/services/workflow_engine.py`），并在管理端提供基于 React Flow 的可视化编排画布（`/admin/workflows`，源码位于 `frontend/src/pages/admin/workflows.tsx`）。

## 内置节点类型

| 节点类型 | 作用 |
|---|---|
| `start` | 声明输入变量，后续节点通过 `{{start.query}}` 引用 |
| `knowledge` | 检索本地 MySQL 文化知识库（`RagService`） |
| `llm` | 调用任意 OpenAI 兼容大模型（支持阻塞与 SSE 流式） |
| `condition` | 基于变量规则进行条件分支（`true` / `false`） |
| `template` | 使用 `{{node_id.field}}` 语法进行文本模板拼接 |
| `end` | 映射并输出最终工作流结果 |

## 内置默认工作流

首次启动时会自动初始化 3 个已发布工作流：
- `travel-guide`：AI 旅行攻略生成（开始 → 文化知识检索 → LLM 攻略生成 → 结束）
- `session-title`：会话标题自动提炼
- `culture-qa`：基于知识库证据的乡村文化导游问答

## 如何扩展自定义节点

1. **后端**：在 `backend/app/services/workflow_engine.py` 的 `WorkflowEngine.run()` 中新增 `elif ntype == "my_node":` 分支，并将输出写入 `context[nid]`。
2. **前端**：在 `frontend/src/pages/admin/workflows.tsx` 的 `NODE_META` 与 `nodeTypes` 中注册节点图标与配色，并在右侧属性面板添加配置表单即可。
