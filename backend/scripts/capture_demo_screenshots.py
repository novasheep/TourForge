"""比赛演示截图脚本：用本机 Chrome 打开各页面并保存截图到 docs/demo_video/screenshots。"""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = "http://localhost:5175"
OUT = Path(r"D:\Code\City\docs\demo_video\screenshots")
OUT.mkdir(parents=True, exist_ok=True)

# (文件名, 路径, 是否需登录, 视口宽, 视口高, 额外等待毫秒)
SHOTS = [
    ("01_home.png", "/", False, 1600, 1000, 1500),
    ("02_discover.png", "/discover", False, 1600, 1000, 1200),
    ("03_destination_guangfulin.png", "/destinations/22", False, 1600, 1000, 3500),
    ("04_destination_hongcun.png", "/destinations/3", False, 1600, 1000, 3000),
    ("05_culture.png", "/culture", False, 1600, 1000, 1500),
    ("06_community.png", "/community", False, 1600, 1100, 2500),
    ("07_community_post_guangfulin.png", "/community/14", False, 1600, 1100, 4000),
    ("08_spot_detail.png", "/destinations/22/spots/193", False, 1600, 1100, 2500),
    ("09_login.png", "/login", False, 1400, 900, 1200),
]


def login_admin(page) -> None:
    page.goto(f"{BASE}/login", wait_until="load", timeout=60000)
    page.fill('input[name="username"]', "admin")
    page.fill('input[name="password"]', "admin@2026")
    page.click("button:has-text('登录并继续')")
    page.wait_for_timeout(2500)


def main() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(viewport={"width": 1600, "height": 1000}, device_scale_factor=1.5)
        page = ctx.new_page()
        for name, path, _need_login, w, h, wait in SHOTS:
            page.set_viewport_size({"width": w, "height": h})
            page.goto(BASE + path, wait_until="load", timeout=60000)
            page.wait_for_timeout(wait)
            page.screenshot(path=str(OUT / name), full_page=False)
            print("shot", name, flush=True)

        # 登录后的管理端与用户端
        login_admin(page)
        admin_shots = [
            ("10_admin_dashboard.png", "/admin", 1400, 1150, 2500),
            ("11_admin_analytics.png", "/admin/analytics", 1600, 1200, 3500),
            ("12_admin_algorithm_lab.png", "/admin/algorithm-lab", 1600, 1300, 3000),
            ("13_admin_algorithm_screen.png", "/admin/algorithm-lab/screen/35", 1600, 1000, 5000),
            ("14_admin_algorithm_detail.png", "/admin/algorithm-lab/experiments/35", 1600, 1200, 3500),
            ("15_admin_resources.png", "/admin/resources", 1600, 1100, 2500),
            ("16_admin_resource_detail.png", "/admin/resources/196", 1600, 1100, 2500),
            ("17_admin_villages.png", "/admin/villages", 1600, 1100, 2500),
            ("18_admin_users.png", "/admin/users", 1600, 1100, 2200),
            ("19_admin_knowledge.png", "/admin/knowledge", 1600, 1100, 2200),
            ("20_admin_logs.png", "/admin/logs", 1600, 1100, 2200),
            ("21_admin_settings.png", "/admin/settings", 1600, 1100, 2200),
            ("22_user_ai.png", "/app/ai", 1500, 1000, 3500),
            ("23_user_trips.png", "/app/trips", 1500, 1000, 2500),
            ("24_user_itinerary_detail.png", "/app/itineraries/136", 1500, 1200, 5000),
            ("25_user_favorites.png", "/app/favorites", 1500, 1000, 2500),
            ("26_user_shares.png", "/app/shares", 1500, 1000, 2500),
            ("27_merchant_overview.png", "/merchant", 1400, 1000, 2500),
        ]
        for name, path, w, h, wait in admin_shots:
            page.set_viewport_size({"width": w, "height": h})
            page.goto(BASE + path, wait_until="load", timeout=60000)
            page.wait_for_timeout(wait)
            page.screenshot(path=str(OUT / name), full_page=False)
            print("shot", name, flush=True)

        browser.close()
    print("done ->", OUT)


if __name__ == "__main__":
    sys.exit(main())
