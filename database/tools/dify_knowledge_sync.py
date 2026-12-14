"""把 MySQL 中的村落知识生成 Markdown 并同步到本地 Dify 知识库（dataset）。

系统边界：MySQL 存界面展示数据；用户会话与 AI 问答所需的村落知识以 Markdown
形式同步到 Dify 知识库，供 Chatflow / 工作流检索。

用法: python database/tools/dify_knowledge_sync.py
前置: Dify 已启动（http://localhost），且已运行过 database/tools/dify_setup.py 完成初始化。
脚本幂等：按dataset 名称复用知识库；按文档名称去重，已存在则跳过。
"""
import base64
import http.cookiejar
import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

CONSOLE = "http://localhost/console/api"
SERVICE = "http://localhost/v1"
DATASET_NAME = "乡见共生-村落文化知识库"
EMBEDDING_PROVIDER = "langgenius/ollama/ollama"
EMBEDDING_MODEL = "bge-m3:latest"
ADMIN_EMAIL = "admin@xiangjian.local"
ADMIN_PASSWORD = "Xiangjian123456"

jar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))


def call(url, data=None, method="GET", token=None, form=False):
    if form:
        body = data
        headers = {"Content-Type": "application/json"}
    else:
        body = json.dumps(data).encode() if data is not None else None
        headers = {"Content-Type": "application/json"}
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    else:
        csrf = next((c.value for c in jar if c.name == "csrf_token"), "")
        if csrf:
            req.add_header("X-CSRF-Token", csrf)
    try:
        with opener.open(req, timeout=90) as r:
            text = r.read().decode()
            return r.status, (json.loads(text) if text else {})
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:400]


def login():
    pwd = base64.b64encode(ADMIN_PASSWORD.encode()).decode()
    call(f"{CONSOLE}/login", {"email": ADMIN_EMAIL, "password": pwd, "language": "zh-Hans"}, "POST")
    return next((c.value for c in jar if c.name == "csrf_token"), "")


def ensure_dataset():
    _, resp = call(f"{CONSOLE}/datasets?page=1&limit=100")
    for ds in (resp.get("data") or []):
        if ds.get("name") == DATASET_NAME:
            return ds["id"], ds.get("indexing_technique")
    # 使用 Ollama 的 bge-m3 向量模型做高质量（向量）检索
    payload = {
        "name": DATASET_NAME,
        "description": "乡见·共生 2.0 村落文化知识库（由 MySQL 村落/资源生成 Markdown 同步）",
        "indexing_technique": "high_quality",
        "embedding_model": EMBEDDING_MODEL,
        "embedding_model_provider": EMBEDDING_PROVIDER,
        "permission": "only_me",
    }
    status, resp = call(f"{CONSOLE}/datasets", payload, "POST")
    if status not in (200, 201) or not isinstance(resp, dict) or "id" not in resp:
        # 回退：若向量模型不可用，退回经济模式
        payload.pop("embedding_model", None)
        payload.pop("embedding_model_provider", None)
        payload["indexing_technique"] = "economy"
        status, resp = call(f"{CONSOLE}/datasets", payload, "POST")
    if status not in (200, 201):
        raise SystemExit(f"创建知识库失败：{status} {resp}")
    return resp["id"], resp.get("indexing_technique")


def ensure_dataset_key():
    status, resp = call(f"{CONSOLE}/datasets/api-keys", {"scope": "all"}, "POST")
    if status in (200, 201) and isinstance(resp, dict) and resp.get("token"):
        return resp["token"]
    _, resp = call(f"{CONSOLE}/datasets/api-keys")
    keys = resp.get("data") or []
    if keys:
        return keys[0]["token"]
    raise SystemExit(f"获取知识库 API Key 失败：{status} {resp}")


def existing_doc_names(dataset_id: str, key: str):
    _, resp = call(f"{SERVICE}/datasets/{dataset_id}/documents?page=1&limit=100", token=key)
    return {d.get("name") for d in (resp.get("data") or [])}


def sync_documents(dataset_id: str, key: str):
    from knowledge_md import all_documents

    have = existing_doc_names(dataset_id, key)
    created = 0
    for village, md in all_documents():
        name = f"{village.name}.md"
        if name in have:
            print(f"跳过（已存在）：{name}")
            continue
        payload = {
            "name": name,
            "text": md,
            "indexing_technique": "high_quality",
            "embedding_model": EMBEDDING_MODEL,
            "embedding_model_provider": EMBEDDING_PROVIDER,
            "process_rule": {"mode": "automatic"},
        }
        status, resp = call(f"{SERVICE}/datasets/{dataset_id}/document/create-by-text", payload, "POST", token=key)
        if status in (200, 201):
            created += 1
            print(f"已同步：{name}")
        else:
            payload["indexing_technique"] = "economy"
            status, resp = call(f"{SERVICE}/datasets/{dataset_id}/document/create-by-text", payload, "POST", token=key)
            print(f"同步 {name}：{status} {str(resp)[:120] if status not in (200, 201) else 'ok'}")
    return created


def main():
    print("1) 登录 Dify 控制台")
    if not login():
        raise SystemExit("登录失败，请确认 Dify 已启动（http://localhost）")
    print("2) 准备知识库")
    dataset_id, technique = ensure_dataset()
    print(f"   dataset_id = {dataset_id}（索引方式：{technique}）")
    key = ensure_dataset_key()
    print("3) 同步村落知识文档")
    created = sync_documents(dataset_id, key)
    print(f"完成，新增 {created} 份文档。")


if __name__ == "__main__":
    main()
