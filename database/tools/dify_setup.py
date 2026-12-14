"""在本地 Dify 中配置 DeepSeek 供应商、导入并发布乡见·共生工作流、生成 API Key，
随后写入后端 .env。

用法: python database/tools/dify_setup.py
前置: Dify 已通过 docker compose 启动在 http://localhost；后端 .env 已配置 DEEPSEEK_API_KEY。
本脚本可重复运行（会先删除同名旧应用再重新导入）。
"""
import base64
import http.cookiejar
import json
import re
import time
import urllib.request
from pathlib import Path

BASE = "http://localhost/console/api"
ROOT = Path(__file__).resolve().parents[2]
ENV_PATH = ROOT / ".env"
ADMIN_EMAIL = "admin@xiangjian.local"
ADMIN_PASSWORD = "Xiangjian123456"
PROVIDER = "langgenius/deepseek/deepseek"
DEEPSEEK_PLUGIN_IDENTIFIER = (
    "langgenius/deepseek:0.0.24@9e12eef09973667f0eaf4f082af883167e1de88740b22e71e71488d020c3778a"
)

jar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))


def call(path, data=None, method="GET"):
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(BASE + path, data=body, method=method)
    req.add_header("Content-Type", "application/json")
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
    status, _ = call("/login", {"email": ADMIN_EMAIL, "password": pwd, "language": "zh-Hans"}, "POST")
    if status != 200:
        call("/setup", {"email": ADMIN_EMAIL, "name": "xiangjian", "password": ADMIN_PASSWORD}, "POST")
        status, _ = call("/login", {"email": ADMIN_EMAIL, "password": pwd, "language": "zh-Hans"}, "POST")
    return next((c.value for c in jar if c.name == "csrf_token"), "")


def ensure_deepseek_plugin():
    status, resp = call("/workspaces/current/plugin/list")
    installed = {p.get("plugin_id") for p in (resp.get("plugins") or [])} if isinstance(resp, dict) else set()
    if "langgenius/deepseek" in installed:
        return
    print("  安装 DeepSeek 插件…")
    call("/workspaces/current/plugin/install/marketplace",
         {"plugin_unique_identifiers": [DEEPSEEK_PLUGIN_IDENTIFIER]}, "POST")
    for _ in range(20):
        time.sleep(6)
        _, resp = call("/workspaces/current/plugin/list")
        if any(p.get("plugin_id") == "langgenius/deepseek" for p in (resp.get("plugins") or [])):
            return


def configure_deepseek():
    env = ENV_PATH.read_text(encoding="utf-8") if ENV_PATH.exists() else ""
    match = re.search(r"(?m)^DEEPSEEK_API_KEY=(.+)$", env)
    if not match:
        print("  .env 未配置 DEEPSEEK_API_KEY，请在 Dify 界面手动添加 DeepSeek 供应商")
        return
    call(f"/workspaces/current/model-providers/{PROVIDER}/credentials",
         {"credentials": {"api_key": match.group(1).strip()}}, "POST")


def delete_existing_apps():
    _, apps = call("/apps?page=1&limit=50")
    for app in (apps.get("data") or []):
        call(f"/apps/{app['id']}", None, "DELETE")


def import_publish_key(yaml_path: Path):
    content = yaml_path.read_text(encoding="utf-8")
    status, resp = call("/apps/imports", {"mode": "yaml-content", "yaml_content": content}, "POST")
    if not isinstance(resp, dict) or status not in (200, 201, 202):
        raise SystemExit(f"导入失败: {status} {resp}")
    app_id = resp.get("app_id") or (resp.get("app") or {}).get("id")
    if resp.get("status") == "pending":
        _, r2 = call(f"/apps/imports/{resp.get('id')}/confirm", {}, "POST")
        app_id = r2.get("app_id") or app_id
    call(f"/apps/{app_id}/workflows/publish", {}, "POST")
    status, r3 = call(f"/apps/{app_id}/api-keys", {}, "POST")
    return app_id, (r3.get("token") if isinstance(r3, dict) else None)


def upsert_env(updates: dict):
    text = ENV_PATH.read_text(encoding="utf-8") if ENV_PATH.exists() else ""
    for key, value in updates.items():
        if re.search(rf"(?m)^{key}=", text):
            text = re.sub(rf"(?m)^{key}=.*$", f"{key}={value}", text)
        else:
            text += f"\n{key}={value}"
    ENV_PATH.write_text(text, encoding="utf-8")


def main():
    print("1) 登录 Dify")
    if not login():
        raise SystemExit("登录失败，请确认 Dify 已在 http://localhost 启动并完成初始化")
    print("2) 配置 DeepSeek 供应商")
    ensure_deepseek_plugin()
    configure_deepseek()
    print("3) 清理同名旧应用并重新导入发布工作流")
    delete_existing_apps()
    _, guide_key = import_publish_key(ROOT / "data" / "dify" / "workflow-travel-guide.yml")
    _, title_key = import_publish_key(ROOT / "data" / "dify" / "workflow-title.yml")
    print("4) 写入后端 .env")
    updates = {"DIFY_BASE_URL": "http://localhost"}
    if guide_key:
        updates["DIFY_WORKFLOW_API_KEY"] = guide_key
    if title_key:
        updates["DIFY_TITLE_WORKFLOW_API_KEY"] = title_key
    upsert_env(updates)
    print("完成。重启后端后，旅行攻略与标题生成将通过 Dify 工作流执行。")


if __name__ == "__main__":
    main()
