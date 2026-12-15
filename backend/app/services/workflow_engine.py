"""Lightweight in-house DAG Workflow Engine for TourForge.

Replaces external Dify containers with a native, visual-editable workflow engine
supporting: start, knowledge (local RAG), llm (OpenAI-compatible streaming/blocking),
condition, template, and end nodes.
"""

from __future__ import annotations

import json
import re
import time
from collections import defaultdict, deque
from typing import Any, AsyncIterator

import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.workflow import WorkflowDefinition, WorkflowRun
from app.services.rag_service import RagService


VAR_PATTERN = re.compile(r"\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}")


def _resolve_path(context: dict[str, Any], path: str) -> Any:
    parts = path.split(".")
    cur: Any = context
    for p in parts:
        if isinstance(cur, dict) and p in cur:
            cur = cur[p]
        else:
            return ""
    return cur


def render_template(text: str, context: dict[str, Any]) -> str:
    if not text:
        return ""

    def _repl(match: re.Match[str]) -> str:
        val = _resolve_path(context, match.group(1))
        if val is None:
            return ""
        if isinstance(val, (dict, list)):
            return json.dumps(val, ensure_ascii=False)
        return str(val)

    return VAR_PATTERN.sub(_repl, text)


def _topo_sort(nodes: list[dict[str, Any]], edges: list[dict[str, Any]]) -> list[dict[str, Any]]:
    node_map = {n["id"]: n for n in nodes}
    indeg: dict[str, int] = {n["id"]: 0 for n in nodes}
    adj: dict[str, list[str]] = defaultdict(list)
    for e in edges:
        src, dst = e.get("source"), e.get("target")
        if src in node_map and dst in node_map:
            adj[src].append(dst)
            indeg[dst] += 1

    q = deque([nid for nid, d in indeg.items() if d == 0])
    order: list[dict[str, Any]] = []
    while q:
        nid = q.popleft()
        order.append(node_map[nid])
        for nxt in adj[nid]:
            indeg[nxt] -= 1
            if indeg[nxt] == 0:
                q.append(nxt)
    # Append any disconnected/cyclic leftovers safely
    seen = {n["id"] for n in order}
    for n in nodes:
        if n["id"] not in seen:
            order.append(n)
    return order


def _llm_endpoint(provider: str = "deepseek") -> tuple[str, str, str]:
    settings = get_settings()
    if provider == "spark":
        return (
            (settings.spark_base_url or "https://spark-api-open.xf-yun.com/v1").rstrip("/"),
            settings.spark_api_key or "",
            settings.spark_model or "lite",
        )
    base = (settings.deepseek_base_url or "https://api.deepseek.com").rstrip("/")
    if not base.endswith("/v1"):
        base = f"{base}/v1"
    return base, settings.deepseek_api_key or "", settings.deepseek_model or "deepseek-chat"


async def _call_llm_blocking(
    *,
    system_prompt: str,
    user_prompt: str,
    provider: str = "deepseek",
    model: str = "",
    temperature: float = 0.7,
    max_tokens: int = 2048,
) -> tuple[str, str]:
    base_url, api_key, default_model = _llm_endpoint(provider)
    if not api_key:
        raise RuntimeError(f"未配置 {provider} API Key，请在管理端「系统设置 -> API 密钥配置」中填写。")
    messages = []
    if system_prompt:
        if "[STRICT LANGUAGE REQUIREMENT]" in user_prompt or (
            bool(re.search(r"[A-Za-z]", user_prompt)) and not bool(re.search(r"[\u4e00-\u9fff]", user_prompt))
        ):
            system_prompt = (
                "You are TourForge's AI travel planner and assistant. "
                "CRITICAL: The user's request is in English. You MUST think, reason, and write your ENTIRE response strictly in English "
                "(translate any Chinese POI names or reference snippets into natural English with optional pinyin/original name in parentheses). "
                "Never output Chinese headings, bullet points, or prose. "
                "If using Markdown tables, ensure valid GFM table syntax with no blank lines between header, separator, and rows."
            )
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": user_prompt})
    payload = {
        "model": model or default_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": False,
    }
    async with httpx.AsyncClient(timeout=90) as client:
        resp = await client.post(
            f"{base_url}/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json=payload,
        )
        resp.raise_for_status()
        data = resp.json()
    msg = (data.get("choices") or [{}])[0].get("message") or {}
    return str(msg.get("content") or ""), str(msg.get("reasoning_content") or "")


async def _call_llm_streaming(
    *,
    system_prompt: str,
    user_prompt: str,
    provider: str = "deepseek",
    model: str = "",
    temperature: float = 0.7,
    max_tokens: int = 4096,
) -> AsyncIterator[dict[str, str]]:
    base_url, api_key, default_model = _llm_endpoint(provider)
    if not api_key:
        raise RuntimeError(f"未配置 {provider} API Key，请在管理端「系统设置 -> API 密钥配置」中填写。")
    messages = []
    if system_prompt:
        if "[STRICT LANGUAGE REQUIREMENT]" in user_prompt or (
            bool(re.search(r"[A-Za-z]", user_prompt)) and not bool(re.search(r"[\u4e00-\u9fff]", user_prompt))
        ):
            system_prompt = (
                "You are TourForge's AI travel planner and assistant. "
                "CRITICAL: The user's request is in English. You MUST think, reason, and write your ENTIRE response strictly in English "
                "(translate any Chinese POI names or reference snippets into natural English with optional pinyin/original name in parentheses). "
                "Never output Chinese headings, bullet points, or prose. "
                "If using Markdown tables, ensure valid GFM table syntax with no blank lines between header, separator, and rows."
            )
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": user_prompt})
    payload = {
        "model": model or default_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": True,
    }
    async with httpx.AsyncClient(timeout=120) as client:
        async with client.stream(
            "POST",
            f"{base_url}/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json=payload,
        ) as resp:
            resp.raise_for_status()
            async for line in resp.aiter_lines():
                if not line.startswith("data:"):
                    continue
                raw = line[5:].strip()
                if not raw or raw == "[DONE]":
                    continue
                try:
                    chunk = json.loads(raw)
                except Exception:
                    continue
                delta = (chunk.get("choices") or [{}])[0].get("delta") or {}
                if delta.get("reasoning_content"):
                    yield {"type": "reasoning", "text": str(delta["reasoning_content"])}
                if delta.get("content"):
                    yield {"type": "delta", "text": str(delta["content"])}


class WorkflowEngine:
    def __init__(self, db: Session):
        self.db = db
        self.rag = RagService()

    def get_by_slug(self, slug: str, *, use_published: bool = True) -> tuple[WorkflowDefinition | None, dict[str, Any]]:
        wf = self.db.query(WorkflowDefinition).filter(WorkflowDefinition.slug == slug).first()
        if not wf:
            return None, {}
        graph = (wf.published_graph_json if (use_published and wf.published_graph_json) else wf.graph_json) or {}
        return wf, graph

    async def run(
        self,
        workflow: WorkflowDefinition,
        inputs: dict[str, Any],
        *,
        use_published: bool = False,
        record_run: bool = True,
    ) -> dict[str, Any]:
        graph = (workflow.published_graph_json if (use_published and workflow.published_graph_json) else workflow.graph_json) or {}
        nodes = graph.get("nodes") or []
        edges = graph.get("edges") or []
        ordered = _topo_sort(nodes, edges)

        t0 = time.perf_counter()
        context: dict[str, Any] = {"inputs": dict(inputs), "start": dict(inputs)}
        traces: list[dict[str, Any]] = []
        skipped: set[str] = set()
        outputs: dict[str, Any] = {}
        error_msg: str | None = None

        run_row: WorkflowRun | None = None
        if record_run:
            run_row = WorkflowRun(
                workflow_id=workflow.id,
                slug=workflow.slug,
                status="running",
                inputs_json=inputs,
            )
            self.db.add(run_row)
            self.db.commit()
            self.db.refresh(run_row)

        try:
            for node in ordered:
                nid = node["id"]
                ntype = node.get("type") or (node.get("data") or {}).get("nodeType") or "llm"
                data = node.get("data") or {}
                title = data.get("label") or nid

                if nid in skipped:
                    traces.append({"node_id": nid, "node_type": ntype, "title": title, "status": "skipped", "duration_ms": 0})
                    continue

                nt0 = time.perf_counter()
                node_out: dict[str, Any] = {}

                if ntype == "start":
                    node_out = dict(inputs)
                    context[nid] = node_out
                    context["start"] = node_out
                elif ntype == "knowledge":
                    query_tpl = data.get("query") or "{{start.query}}"
                    query = render_template(query_tpl, context).strip()
                    top_k = int(data.get("top_k") or 4)
                    hits = self.rag.search(self.db, query, top_k=top_k) if query else []
                    joined = "\n\n".join(
                        f"【{h.get('title') or h.get('document_name') or '资料'}】\n{h.get('content') or h.get('snippet') or ''}"
                        for h in hits
                    )
                    node_out = {"context": joined, "hits": hits, "count": len(hits)}
                    context[nid] = node_out
                elif ntype == "condition":
                    var_val = render_template(str(data.get("variable") or ""), context).strip()
                    op = data.get("operator") or "not_empty"
                    target = str(data.get("value") or "")
                    if op == "not_empty":
                        passed = bool(var_val)
                    elif op == "contains":
                        passed = target in var_val
                    elif op == "equals":
                        passed = var_val == target
                    else:
                        passed = bool(var_val)
                    node_out = {"result": passed}
                    context[nid] = node_out
                    # Mark non-matching branch targets as skipped
                    skip_handle = "false" if passed else "true"
                    for e in edges:
                        if e.get("source") == nid and e.get("sourceHandle") == skip_handle:
                            skipped.add(e.get("target", ""))
                elif ntype == "template":
                    rendered = render_template(str(data.get("template") or ""), context)
                    node_out = {"text": rendered}
                    context[nid] = node_out
                elif ntype == "llm":
                    sys_p = render_template(str(data.get("system_prompt") or ""), context)
                    usr_p = render_template(str(data.get("user_prompt") or "{{start.query}}"), context)
                    text, reasoning = await _call_llm_blocking(
                        system_prompt=sys_p,
                        user_prompt=usr_p,
                        provider=str(data.get("provider") or "deepseek"),
                        model=str(data.get("model") or ""),
                        temperature=float(data.get("temperature") if data.get("temperature") is not None else 0.7),
                        max_tokens=int(data.get("max_tokens") or 2048),
                    )
                    node_out = {"text": text, "reasoning": reasoning}
                    context[nid] = node_out
                elif ntype == "end":
                    out_tpl = str(data.get("output_template") or "")
                    if out_tpl:
                        outputs = {"text": render_template(out_tpl, context)}
                    else:
                        # Default to last llm/template output
                        last_text = ""
                        for t in reversed(traces):
                            if t.get("node_type") in ("llm", "template"):
                                last_text = str((context.get(t["node_id"]) or {}).get("text") or "")
                                break
                        outputs = {"text": last_text}
                    node_out = outputs
                    context[nid] = node_out

                dur = int((time.perf_counter() - nt0) * 1000)
                preview = str(node_out.get("text") or node_out.get("context") or node_out.get("result") or "")[:240]
                traces.append(
                    {
                        "node_id": nid,
                        "node_type": ntype,
                        "title": title,
                        "status": "succeeded",
                        "duration_ms": dur,
                        "output_preview": preview,
                    }
                )
        except Exception as exc:
            error_msg = str(exc)
            traces.append({"node_id": "error", "node_type": "error", "title": "执行异常", "status": "failed", "duration_ms": 0, "error": error_msg})

        total_ms = int((time.perf_counter() - t0) * 1000)
        status = "failed" if error_msg else "succeeded"

        if run_row:
            run_row.status = status
            run_row.outputs_json = outputs
            run_row.node_traces_json = traces
            run_row.total_ms = total_ms
            run_row.error = error_msg
            self.db.commit()

        return {
            "run_id": run_row.id if run_row else None,
            "status": status,
            "outputs": outputs,
            "traces": traces,
            "total_ms": total_ms,
            "error": error_msg,
        }

    async def stream_by_slug(self, slug: str, inputs: dict[str, Any]) -> AsyncIterator[dict[str, Any]]:
        """Stream execution for the final LLM node of a published workflow."""
        wf, graph = self.get_by_slug(slug, use_published=True)
        if not wf:
            raise RuntimeError(f"未找到工作流: {slug}")
        nodes = graph.get("nodes") or []
        edges = graph.get("edges") or []
        ordered = _topo_sort(nodes, edges)
        context: dict[str, Any] = {"inputs": dict(inputs), "start": dict(inputs)}

        # Find the last LLM node to stream
        llm_ids = [n["id"] for n in ordered if (n.get("type") or (n.get("data") or {}).get("nodeType")) == "llm"]
        stream_target = llm_ids[-1] if llm_ids else None

        for node in ordered:
            nid = node["id"]
            ntype = node.get("type") or (node.get("data") or {}).get("nodeType") or "llm"
            data = node.get("data") or {}

            if ntype == "start":
                context[nid] = dict(inputs)
                context["start"] = dict(inputs)
            elif ntype == "knowledge":
                query = render_template(str(data.get("query") or "{{start.query}}"), context).strip()
                hits = self.rag.search(self.db, query, top_k=int(data.get("top_k") or 4)) if query else []
                joined = "\n\n".join(
                    f"【{h.get('title') or h.get('document_name') or '资料'}】\n{h.get('content') or h.get('snippet') or ''}"
                    for h in hits
                )
                context[nid] = {"context": joined, "hits": hits, "count": len(hits)}
            elif ntype == "template":
                context[nid] = {"text": render_template(str(data.get("template") or ""), context)}
            elif ntype == "llm":
                sys_p = render_template(str(data.get("system_prompt") or ""), context)
                usr_p = render_template(str(data.get("user_prompt") or "{{start.query}}"), context)
                if nid == stream_target:
                    full_text = []
                    async for ev in _call_llm_streaming(
                        system_prompt=sys_p,
                        user_prompt=usr_p,
                        provider=str(data.get("provider") or "deepseek"),
                        model=str(data.get("model") or ""),
                        temperature=float(data.get("temperature") if data.get("temperature") is not None else 0.7),
                        max_tokens=int(data.get("max_tokens") or 4096),
                    ):
                        if ev["type"] == "delta":
                            full_text.append(ev["text"])
                        yield ev
                    context[nid] = {"text": "".join(full_text)}
                else:
                    text, reasoning = await _call_llm_blocking(
                        system_prompt=sys_p,
                        user_prompt=usr_p,
                        provider=str(data.get("provider") or "deepseek"),
                        model=str(data.get("model") or ""),
                        temperature=float(data.get("temperature") if data.get("temperature") is not None else 0.7),
                        max_tokens=int(data.get("max_tokens") or 2048),
                    )
                    context[nid] = {"text": text, "reasoning": reasoning}


DEFAULT_WORKFLOWS: list[dict[str, Any]] = [
    {
        "slug": "travel-guide",
        "name": "AI 旅行攻略生成",
        "description": "结合用户需求、本地文化知识库与已核验行程点位，流式生成结构化旅行攻略。",
        "category": "workflow",
        "is_system": True,
        "graph": {
            "nodes": [
                {
                    "id": "start",
                    "type": "start",
                    "position": {"x": 60, "y": 140},
                    "data": {"label": "开始", "nodeType": "start", "inputs": ["query", "itinerary_summary", "user_location"]},
                },
                {
                    "id": "kb_1",
                    "type": "knowledge",
                    "position": {"x": 300, "y": 140},
                    "data": {"label": "文化知识检索", "nodeType": "knowledge", "query": "{{start.query}}", "top_k": 4},
                },
                {
                    "id": "llm_1",
                    "type": "llm",
                    "position": {"x": 580, "y": 140},
                    "data": {
                        "label": "攻略生成 (LLM)",
                        "nodeType": "llm",
                        "provider": "deepseek",
                        "model": "",
                        "temperature": 0.7,
                        "max_tokens": 4096,
                        "system_prompt": "You are TourForge's AI travel planner. Based on the user's request, reference materials, and verified itinerary stops, generate a clear, practical, warm travel guide. Never fabricate ticket prices, opening hours, or coordinates. Always think and respond strictly in the same language as the user's question (English for English queries, Chinese for Chinese queries).",
                        "user_prompt": "用户需求：{{start.query}}\n用户位置：{{start.user_location}}\n已核验行程参考：\n{{start.itinerary_summary}}\n\n相关文化知识：\n{{kb_1.context}}",
                    },
                },
                {
                    "id": "end",
                    "type": "end",
                    "position": {"x": 860, "y": 140},
                    "data": {"label": "结束", "nodeType": "end", "output_template": "{{llm_1.text}}"},
                },
            ],
            "edges": [
                {"id": "e1", "source": "start", "target": "kb_1"},
                {"id": "e2", "source": "kb_1", "target": "llm_1"},
                {"id": "e3", "source": "llm_1", "target": "end"},
            ],
        },
    },
    {
        "slug": "session-title",
        "name": "会话标题自动生成",
        "description": "根据用户首条提问提炼 8-14 字的简洁中文会话标题。",
        "category": "workflow",
        "is_system": True,
        "graph": {
            "nodes": [
                {
                    "id": "start",
                    "type": "start",
                    "position": {"x": 80, "y": 140},
                    "data": {"label": "开始", "nodeType": "start", "inputs": ["message"]},
                },
                {
                    "id": "llm_title",
                    "type": "llm",
                    "position": {"x": 360, "y": 140},
                    "data": {
                        "label": "标题提炼 (LLM)",
                        "nodeType": "llm",
                        "provider": "deepseek",
                        "model": "",
                        "temperature": 0.3,
                        "max_tokens": 64,
                        "system_prompt": "Summarize the user's travel query into a concise title (3-7 words in English if the query is in English, or 6-14 characters in Chinese if the query is in Chinese). Output only the title itself without quotes or punctuation.",
                        "user_prompt": "{{start.message}}",
                    },
                },
                {
                    "id": "end",
                    "type": "end",
                    "position": {"x": 660, "y": 140},
                    "data": {"label": "结束", "nodeType": "end", "output_template": "{{llm_title.text}}"},
                },
            ],
            "edges": [
                {"id": "e1", "source": "start", "target": "llm_title"},
                {"id": "e2", "source": "llm_title", "target": "end"},
            ],
        },
    },
    {
        "slug": "culture-qa",
        "name": "乡村文化导游问答",
        "description": "基于平台已审核的文化知识库回答非遗、历史、村落文化问题，无资料时如实提示。",
        "category": "chatflow",
        "is_system": True,
        "graph": {
            "nodes": [
                {
                    "id": "start",
                    "type": "start",
                    "position": {"x": 60, "y": 140},
                    "data": {"label": "开始", "nodeType": "start", "inputs": ["query"]},
                },
                {
                    "id": "kb_culture",
                    "type": "knowledge",
                    "position": {"x": 300, "y": 140},
                    "data": {"label": "知识库检索", "nodeType": "knowledge", "query": "{{start.query}}", "top_k": 5},
                },
                {
                    "id": "llm_qa",
                    "type": "llm",
                    "position": {"x": 580, "y": 140},
                    "data": {
                        "label": "文化讲解 (LLM)",
                        "nodeType": "llm",
                        "provider": "deepseek",
                        "model": "",
                        "temperature": 0.4,
                        "max_tokens": 1500,
                        "system_prompt": "You are TourForge's cultural & travel guide. Prioritize retrieved knowledge base excerpts when available; if none match, answer helpfully using general travel knowledge without fabricating unverified ticket prices or coordinates. Always reply in the same language as the user's question.",
                        "user_prompt": "用户问题：{{start.query}}\n\n参考文化资料：\n{{kb_culture.context}}",
                    },
                },
                {
                    "id": "end",
                    "type": "end",
                    "position": {"x": 860, "y": 140},
                    "data": {"label": "结束", "nodeType": "end", "output_template": "{{llm_qa.text}}"},
                },
            ],
            "edges": [
                {"id": "e1", "source": "start", "target": "kb_culture"},
                {"id": "e2", "source": "kb_culture", "target": "llm_qa"},
                {"id": "e3", "source": "llm_qa", "target": "end"},
            ],
        },
    },
]


def ensure_default_workflows(db: Session) -> None:
    for item in DEFAULT_WORKFLOWS:
        exists = db.query(WorkflowDefinition).filter(WorkflowDefinition.slug == item["slug"]).first()
        if not exists:
            db.add(
                WorkflowDefinition(
                    slug=item["slug"],
                    name=item["name"],
                    description=item["description"],
                    category=item["category"],
                    status="published",
                    version=1,
                    is_system=item["is_system"],
                    graph_json=item["graph"],
                    published_graph_json=item["graph"],
                )
            )
    db.commit()
