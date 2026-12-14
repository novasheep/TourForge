# Built-in AI Workflow Studio

TourForge includes a native DAG workflow engine (`backend/app/services/workflow_engine.py`) and a visual React Flow editor (`frontend/src/pages/admin/workflows.tsx`) in the Admin Console (`/admin/workflows`).

## Built-in Node Types

| Node Type | Purpose |
|---|---|
| `start` | Declares input variables accessible via `{{start.query}}` |
| `knowledge` | Queries local MySQL cultural knowledge base (`RagService`) |
| `llm` | Calls any OpenAI-compatible LLM (blocking or SSE streaming) |
| `condition` | Branches execution (`true` / `false`) based on variable rules |
| `template` | Formats text using `{{node_id.field}}` placeholders |
| `end` | Maps final workflow outputs |

## Pre-seeded System Workflows

On first startup, TourForge automatically seeds three published workflows:
- `travel-guide`: Multi-step travel itinerary guide generator (Start → Knowledge → LLM → End)
- `session-title`: Concise conversation title extractor
- `culture-qa`: Evidence-grounded cultural Q&A

## Adding a Custom Node Type

1. **Backend**: Add an `elif ntype == "my_node":` branch in `WorkflowEngine.run()` inside `backend/app/services/workflow_engine.py` and store outputs in `context[nid]`.
2. **Frontend**: Register the node icon and color in `NODE_META` and `nodeTypes` inside `frontend/src/pages/admin/workflows.tsx`, then add its inspector form fields in the right panel.
