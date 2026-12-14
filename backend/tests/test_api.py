import os
import random
import asyncio
from pathlib import Path
from fastapi.testclient import TestClient
from typing import Optional
from uuid import uuid4

TEST_DB = Path(__file__).resolve().parents[1] / ".pytest_xiangjian.db"
TEST_DB.unlink(missing_ok=True)
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"

from app.main import app
from app.api.itineraries import _admin_terms, _city_hint, _infer_route_scope, _infer_transport_mode, _thin_route_points
from app.agents.orchestrator import XiangjianAgent
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import ActivitySlot, MerchantMember, Resource, Role, ScenicSpot, UserAccount, UserRole, VrScene
from app.services.algorithm_lab.experiment_service import AlgorithmExperimentService, Candidate
from app.services.geo_trust_service import GeoTrustService
from app.services.guide_stops import parse_structured_stops
from app.services.llm_service import LlmService


client = TestClient(app)
TEST_PASSWORD = "RealTest123"


def test_community_edit_preserves_long_markdown():
    with client:
        owner, other = auth_headers("user"), auth_headers("user")
        post = client.post("/api/community/posts", headers=owner, json={"title": "长攻略回归", "status": "published", "content": "原正文"}).json()
        content = "## 每日行程\n\n早餐、午餐、晚餐与住宿。\n" * 4000 + "\n结尾标记：完整保存"
        response = client.patch(f"/api/community/posts/{post['id']}", headers=owner, json={"content": content})
        assert response.status_code == 200
        assert response.json()["content"] == content
        assert client.get(f"/api/community/posts/{post['id']}", headers=owner).json()["content"] == content
        assert client.patch(f"/api/community/posts/{post['id']}", headers=other, json={"content": "越权"}).status_code == 403


def test_guangfulin_panorama_uses_official_webpage_without_replacing_sources():
    from app.models import CultureDocument, Village
    from app.services.travel_evidence import panorama_links
    with client, SessionLocal() as db:
        village = Village(name="广富林文化遗址", province="上海市", city="上海市", district="松江区", source_url="https://www.meet-in-shanghai.net/")
        db.add(village)
        db.flush()
        doc = CultureDocument(village_id=village.id, title="360°云游", content="官方全景", source_url="https://pano.gflpark.com/pano/?module=pano", review_status="source_confirmed")
        db.add(doc)
        db.flush()
        assert panorama_links(db, "上海松江广富林两日游") == [{"title": "广富林文化遗址 · 360°云游", "url": doc.source_url, "village_id": village.id}]
        assert village.source_url == "https://www.meet-in-shanghai.net/"
        doc.source_url = "javascript:alert(1)"
        db.flush()
        assert panorama_links(db, "广富林") == []
        db.rollback()


def test_stream_rejects_stale_foreign_session_but_allows_new_owned_session(monkeypatch):
    from app.services.session_service import SessionService
    seen = []

    async def local_stream(self, request, guest_key=None):
        row = SessionService(self.db).get_or_create(request.session_id, guest_key, None)
        self.db.commit()
        seen.append((row.id, row.guest_id))
        yield {"type": "session", "session_id": row.id}
        yield {"type": "delta", "text": "隔离测试攻略"}
        yield {"type": "done", "itinerary_id": None}

    monkeypatch.setattr(XiangjianAgent, "chat_stream", local_stream)
    with client:
        first, second = auth_headers("user"), auth_headers("user")
        created = client.post("/api/agent/chat/stream", headers=first, json={"message": "测试"})
        assert created.status_code == 200
        foreign_id, foreign_owner = seen[-1]
        denied = client.post("/api/agent/chat/stream", headers=second,
                             json={"message": "测试", "session_id": foreign_id})
        assert denied.status_code == 404
        assert len(seen) == 1  # 归属校验在调用模型之前完成。
        fresh = client.post("/api/agent/chat/stream", headers=second, json={"message": "测试"})
        assert fresh.status_code == 200
        assert '"type": "done"' in fresh.text
        assert seen[-1][0] != foreign_id and seen[-1][1] != foreign_owner


def test_reference_admission_requires_role_confirmation_and_author_consent():
    from app.models import CommunityPost
    with TestClient(app) as browser:
        ordinary = auth_headers("user")
        admin = auth_headers("admin")
        assert browser.get("/api/admin/knowledge/candidates").status_code == 403
        assert browser.get("/api/admin/knowledge/candidates", headers=ordinary).status_code == 403
        available = browser.get("/api/admin/knowledge/candidates", headers=admin).json()
        assert available["mode"] == "manual"
        village_id = available["villages"][0]["id"]
        payload = {"source_type": "village", "source_id": village_id, "village_id": village_id}
        assert browser.post("/api/admin/knowledge/admit", headers=admin, json=payload).status_code == 400
        admitted = browser.post("/api/admin/knowledge/admit", headers=admin, json={**payload, "confirm": True})
        assert admitted.status_code == 200
        assert admitted.json()["synced"] is False
        again = browser.post("/api/admin/knowledge/admit", headers=admin, json={**payload, "confirm": True})
        assert again.json()["id"] == admitted.json()["id"]
        post = browser.post("/api/community/posts", headers=ordinary, json={"title": "原创参考", "content": "原创的旅行感受和已记录的来源", "status": "published"}).json()
        payload = {"source_type": "community", "source_id": post["id"], "village_id": village_id, "confirm": True}
        assert browser.post("/api/admin/knowledge/admit", headers=admin, json=payload).status_code == 403
        assert browser.patch(f"/api/community/posts/{post['id']}", headers=admin, json={"knowledge_consent": True}).status_code == 403
        assert browser.patch(f"/api/community/posts/{post['id']}", headers=ordinary, json={"knowledge_consent": True}).status_code == 200
        admitted = browser.post("/api/admin/knowledge/admit", headers=admin, json=payload)
        assert admitted.status_code == 200
        from app.services.travel_evidence import eligible_documents
        with SessionLocal() as db:
            assert admitted.json()["id"] in {d.id for d in eligible_documents(db)}
        browser.patch(f"/api/community/posts/{post['id']}", headers=ordinary, json={"knowledge_consent": False})
        with SessionLocal() as db:
            assert admitted.json()["id"] not in {d.id for d in eligible_documents(db)}


def test_place_intro_owned_cached_and_spark_failure(monkeypatch):
    from app.models import ChatSession, Itinerary, ItineraryItem
    with TestClient(app) as browser:
        account = create_real_account("user")
        login = browser.post("/api/auth/login", json={"username": account["username"], "password": account["password"]}).json()
        headers = {"Authorization": f"Bearer {login['access_token']}"}
        with SessionLocal() as db:
            session = ChatSession(guest_id=f"user:{account['id']}")
            db.add(session)
            db.flush()
            itinerary = Itinerary(session_id=session.id, village_id=1, title="本人行程", status="draft")
            db.add(itinerary)
            db.flush()
            item = ItineraryItem(itinerary_id=itinerary.id, place_name="示例景点", day=1, order_no=1)
            db.add(item)
            db.commit()
            url = f"/api/itineraries/{itinerary.id}/items/{item.id}/introduction"
        assert browser.post(url).status_code == 401
        assert browser.post(url, headers=auth_headers("admin")).status_code == 404
        async def unavailable(*args, **kwargs):
            return ""
        monkeypatch.setattr(LlmService, "_spark_chat", unavailable)
        assert browser.post(url, headers=headers).status_code == 502
        async def intro(*args, **kwargs):
            return "这是依据已有材料生成的景点介绍。"
        monkeypatch.setattr(LlmService, "_spark_chat", intro)
        first = browser.post(url, headers=headers)
        assert first.status_code == 200
        assert first.json()["cached"] is False
        monkeypatch.setattr(LlmService, "_spark_chat", unavailable)
        assert browser.post(url, headers=headers).json()["cached"] is True


def test_evidence_filters_unreviewed_cross_destination_and_unrelated_web(monkeypatch):
    from app.models import Village, CultureDocument
    from app.services import travel_evidence
    async def no_dify(*args, **kwargs):
        return []
    async def web(*args, **kwargs):
        return [{"title": "无关城市景点", "content": "无关内容", "url": "https://example.com/other", "kind": "web"}]
    async def no_pois(*args, **kwargs):
        return {"results": []}
    monkeypatch.setattr(travel_evidence, "web_references", web)
    monkeypatch.setattr("app.services.dify_service.DifyService.retrieve_knowledge", no_dify)
    monkeypatch.setattr("app.services.amap_service.AmapService.search_places_live", no_pois)
    with TestClient(app), SessionLocal() as db:
        village = Village(name="证据测试甲村", province="测试省", city="证据甲市")
        other = Village(name="证据测试乙村", province="测试省", city="证据乙市")
        db.add_all([village, other]); db.flush()
        good = CultureDocument(village_id=village.id, title="已审核", content="甲村文化", review_status="approved", source_url="https://example.com/first")
        pending = CultureDocument(village_id=village.id, title="未审核", content="甲村传言", review_status="pending")
        wrong = CultureDocument(village_id=other.id, title="其他目的地", content="乙村文化", review_status="approved")
        db.add_all([good, pending, wrong]); db.commit()
        refs, context = asyncio.run(travel_evidence.collect_evidence(db, village.name, "一日游"))
        assert [r["title"] for r in refs] == ["已审核"]
        assert "未获得可靠结果" in context
        assert all(r.get("retrieved_at") for r in refs)
        refs, _ = asyncio.run(travel_evidence.collect_evidence(db, "尚未收录的城市", "规划"))
        assert refs == []


def test_stream_removes_unsourced_ticket_quotes_before_display_and_saves_sources(monkeypatch):
    from types import SimpleNamespace
    from app.models import ChatMessage
    from app.services.dify_service import DifyService
    from app.services.travel_evidence import remove_unsupported_ticket_prices
    assert "50 元" not in remove_unsupported_ticket_prices("- 门票参考 50 元/人")
    assert "预算600元" in remove_unsupported_ticket_prices("预算600元")
    async def intent(*args, **kwargs):
        return {"destination": "证据隔离测试市", "days": 1, "people": 2}
    async def geo(*args, **kwargs):
        return SimpleNamespace(needs_clarification=False, destination_for_planning="证据隔离测试市", village=None, scope=SimpleNamespace(city_hint="测试市"))
    async def title(*args, **kwargs):
        pass
    async def evidence(*args, **kwargs):
        return [{"title": "公开测试参考", "url": "https://example.com/reference", "kind": "web", "confidence": 0.5}], "已检索公开参考"
    async def places(*args, **kwargs):
        return {"results": []}
    async def stream(*args, **kwargs):
        for text in ["推荐参观文化建筑。\n", "- 门票参考", " 50 元/人\n", "请核对最新公告。"]:
            yield "answer", text
    monkeypatch.setattr(LlmService, "structure_travel_intent", intent)
    monkeypatch.setattr(LlmService, "stream_reference_guide", stream)
    monkeypatch.setattr(XiangjianAgent, "_ensure_title", title)
    monkeypatch.setattr("app.services.geo_trust_service.GeoTrustService.resolve_destination", geo)
    monkeypatch.setattr("app.agents.orchestrator.collect_evidence", evidence)
    monkeypatch.setattr("app.services.amap_service.AmapService.search_places_live", places)
    monkeypatch.setattr(DifyService, "workflow_enabled", lambda self: False)
    from app.schemas.common import ChatRequest
    with TestClient(app), SessionLocal() as db:
        async def run():
            return [event async for event in XiangjianAgent(db).chat_stream(ChatRequest(message="证据隔离测试市旅行攻略，1天2人，直接生成"), guest_key="user:1")]
        events = asyncio.run(run())
        assert any(event["type"] == "done" for event in events)
        visible = "".join(event.get("text", "") for event in events if event["type"] in {"delta", "replace"})
        assert "50 元" not in visible
        assert "参考来源" in visible
        message = db.query(ChatMessage).filter(ChatMessage.role == "assistant").order_by(ChatMessage.id.desc()).first()
        assert message.source_refs[0]["title"] == "公开测试参考"


def test_ai_reference_review_uses_long_text_model_without_admitting(monkeypatch):
    from app.models import CultureDocument
    async def review(*args, **kwargs):
        assert kwargs["max_tokens"] >= 16000
        return "建议核对来源日期与地理范围，待人工决定。"
    async def wrong_model(*args, **kwargs):
        raise AssertionError("整村长文审核不应使用短文本模型")
    monkeypatch.setattr(LlmService, "_deepseek_chat", review)
    monkeypatch.setattr(LlmService, "_spark_chat", wrong_model)
    with TestClient(app) as browser:
        headers = auth_headers("admin")
        village_id = browser.get("/api/admin/knowledge/candidates", headers=headers).json()["villages"][0]["id"]
        with SessionLocal() as db:
            count = db.query(CultureDocument).count()
        response = browser.post("/api/admin/knowledge/suggest", headers=headers, json={"source_type": "village", "source_id": village_id, "village_id": village_id})
        assert response.status_code == 200
        assert response.json()["admitted"] is False
        assert response.json()["requires_human_confirmation"] is True
        with SessionLocal() as db:
            assert db.query(CultureDocument).count() == count


def create_real_account(role: str = "user", merchant_id: Optional[int] = None) -> dict:
    username = f"{role}_{uuid4().hex[:10]}"
    db = SessionLocal()
    try:
        for code, name in {"user": "普通用户", "merchant": "经营者", "admin": "系统管理员"}.items():
            if not db.query(Role).filter(Role.code == code).first():
                db.add(Role(code=code, name=name, status="active"))
        db.flush()
        user = UserAccount(
            username=username,
            password_hash=hash_password(TEST_PASSWORD),
            role=role,
            name=f"真实测试{role}",
            status="active",
        )
        db.add(user)
        db.flush()
        role_codes = ["user"]
        if role in {"merchant", "admin"}:
            role_codes.append(role)
        for code in role_codes:
            role_row = db.query(Role).filter(Role.code == code).first()
            if role_row:
                db.add(UserRole(user_id=user.id, role_id=role_row.id, status="active"))
        if role == "merchant" and merchant_id is not None:
            db.add(MerchantMember(user_id=user.id, merchant_id=merchant_id, role="owner", status="active"))
        db.commit()
        db.refresh(user)
        return {"username": username, "password": TEST_PASSWORD, "id": user.id}
    finally:
        db.close()


def auth_headers(role: str = "admin", merchant_id: Optional[int] = None) -> dict:
    account = create_real_account(role, merchant_id=merchant_id)
    login = client.post("/api/auth/login", json={"username": account["username"], "password": account["password"]})
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def test_community_route_validates_publication_and_ignores_client_points(monkeypatch):
    from app.api import map as map_api
    from fastapi import HTTPException
    from app.schemas.common import RoutePlanRequest
    seen = []
    def projection(post_id, db):
        if post_id != 1234:
            raise HTTPException(404, "post not found")
        return {"items": [
            dict(id=1, day=1, order_no=1, place_name="公开甲", longitude=118, latitude=30, verification_status="verified"),
            dict(id=2, day=1, order_no=2, place_name="失效点", longitude=119, latitude=30, verification_status="failed"),
            dict(id=3, day=1, order_no=3, place_name="公开乙", longitude=118.1, latitude=30, verification_status="verified"),
        ]}
    async def plan(db, **kwargs):
        seen.append(kwargs)
        return {"status": "ok", "legs": []}
    monkeypatch.setattr("app.api.community.get_published_itinerary", projection)
    monkeypatch.setattr(map_api, "plan_or_cache", plan)
    payload = dict(scope_type="community_post", scope_id=1234,
                   points=[dict(name="伪造点", longitude=100, latitude=20)])
    for role in ("user", "admin"):
        result = asyncio.run(map_api.route_plan(RoutePlanRequest(**payload), None,
                                               dict(user_id=1, roles=[role])))
        assert result["status"] == "ok"
        assert [p["name"] for p in seen[-1]["points"]] == ["公开甲", "公开乙"]
    try:
        asyncio.run(map_api.route_plan(RoutePlanRequest(**payload), None, dict(user_id=None)))
        assert False, "unauthenticated request was allowed"
    except HTTPException as exc:
        assert exc.status_code == 403
    payload["scope_id"] = 9999
    try:
        asyncio.run(map_api.route_plan(RoutePlanRequest(**payload), None, dict(user_id=1)))
        assert False, "withdrawn or unavailable publication was allowed"
    except HTTPException as exc:
        assert exc.status_code == 404


def test_community_cache_uses_current_points_and_rejects_withdrawn_post(monkeypatch):
    from app.api import map as map_api
    from app.services import route_cache_service as cache
    from fastapi import HTTPException
    points = [dict(name="公开点", longitude=118, latitude=30)]
    calls = []
    def public_points(db, post_id, day):
        if post_id != 1234:
            raise HTTPException(404, "post not found")
        return points
    def cached(db, scope_type, scope_id, mode, fingerprint):
        calls.append((scope_type, scope_id, fingerprint))
        return {"cached": True, "legs": []}
    monkeypatch.setattr(map_api, "_community_points", public_points)
    monkeypatch.setattr(cache, "get_cached_route_by_fingerprint", cached)
    result = map_api.get_route_cached("community_post", 1234, points="私人点:100:20", db=None)
    assert result["cached"]
    assert calls == [("community_post", 1234, cache.route_fingerprint(points, "driving", multi=True))]
    try:
        map_api.get_route_cached("community_post", 9999, db=None)
        assert False, "withdrawn publication cache was allowed"
    except HTTPException as exc:
        assert exc.status_code == 404


def test_health():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_structured_stops_keep_admin_scope_and_auxiliary_flag():
    text = """
===STOPS===
Day1 | 09:00 | 景点 | 广富林文化遗址公园 | 上海市 | 上海市 | 松江区 | 广富林街道 | 上海市松江区广富林文化遗址公园 | 是 | 上海之根
Day1 | 12:00 | 餐厅 | 松江大学城文汇路 | 上海市 | 上海市 | 松江区 | 方松街道 | 上海市松江区文汇路餐饮 | 否 | 午餐补给
===END===
"""
    stops = parse_structured_stops(text)
    assert stops[0]["city"] == "上海市"
    assert stops[0]["district"] == "松江区"
    assert stops[0]["include_in_route"] is True
    assert stops[1]["point_type"] == "餐厅"
    assert stops[1]["include_in_route"] is False


def test_city_aliases_support_destination_without_suffix():
    assert _city_hint("杭州龙井村九溪两日游") == "杭州市"
    assert _city_hint("北京市") == "北京市"
    assert "上海市" in _admin_terms("广富林松江两日游")
    assert _infer_transport_mode("预算3000元", "北京市", "北京市") == "transit"
    assert _infer_transport_mode("我们自驾出行", "北京市", "北京市") == "driving"


def test_local_scope_fills_city_and_thins_same_time_route_points():
    stops = [
        {"day": 1, "arrival_time": "09:00", "place_name": "广富林文化遗址公园", "point_type": "景点", "include_in_route": True},
        {"day": 1, "arrival_time": "09:00", "place_name": "知也禅寺", "point_type": "文化点", "include_in_route": True},
        {"day": 1, "arrival_time": "12:00", "place_name": "文汇路", "point_type": "餐厅", "include_in_route": False},
    ]
    scope = _infer_route_scope(stops, "广富林松江两日游")
    thinned = _thin_route_points(stops)
    assert scope["mode"] == "local"
    assert scope["city"] == "上海市"
    assert thinned[0]["include_in_route"] is True
    assert thinned[1]["include_in_route"] is False
    assert thinned[1]["hidden_reason"]


def test_geo_trust_scope_distinguishes_cross_levels():
    geo = GeoTrustService.__new__(GeoTrustService)
    local = geo.infer_scope([], "我要去广富林玩两天，预算八百")
    cross_district = geo.infer_scope(
        [
            {"province": "上海市", "city": "上海市", "district": "松江区"},
            {"province": "上海市", "city": "上海市", "district": "青浦区"},
        ],
        "上海市内周边两日游",
    )
    cross_province = geo.infer_scope(
        [
            {"province": "江苏省", "city": "苏州市", "district": "吴江区"},
            {"province": "浙江省", "city": "湖州市", "district": "南浔区"},
        ],
        "江浙沪古镇跨省游",
    )
    assert local.fixed_province == "上海市"
    assert local.fixed_city == "上海市"
    assert local.fixed_district == "松江区"
    assert cross_district.cross_district is True
    assert cross_district.cross_city is False
    assert cross_district.fixed_city == "上海市"
    assert cross_province.cross_province is True
    assert cross_province.fixed_province == ""


def test_city_destination_is_not_disambiguated_as_a_poi():
    class UnexpectedPoiSearch:
        async def search_places(self, *args, **kwargs):
            raise AssertionError("city-level destinations should not be searched as POI keywords")

    with client:
        db = SessionLocal()
        try:
            resolved = asyncio.run(
                GeoTrustService(db).resolve_destination("北京", "11月份去北京旅行", amap=UnexpectedPoiSearch())
            )
        finally:
            db.close()

    assert resolved.needs_clarification is False
    assert resolved.resolved_name == "北京市"
    assert resolved.scope.fixed_city == "北京市"


def test_user_location_must_not_leak_into_destination():
    """用户在上海问一个异地的未收录地点时，定位绝不能拼进目的地或干扰解析。"""
    class FakeAmap:
        def __init__(self):
            self.calls = []

        async def search_places(self, keywords, city="", offset=5):
            self.calls.append(city)
            # 返回一个异地真实候选（模拟高德：葛仙村在江西上饶铅山）
            return [
                {
                    "name": "葛仙村度假区",
                    "province": "江西省",
                    "city": "上饶市",
                    "district": "铅山县",
                    "longitude": 117.69,
                    "latitude": 28.09,
                }
            ]

    with client:
        db = SessionLocal()
        try:
            amap = FakeAmap()
            resolved = asyncio.run(
                GeoTrustService(db).resolve_destination(
                    "上饶葛仙村", "给我生成去上饶葛仙村的旅行攻略", amap=amap, user_location="上海市松江区"
                )
            )
        finally:
            db.close()

    # 目的地不含用户定位的行政区
    assert "上海" not in resolved.resolved_name
    assert "松江" not in resolved.resolved_name
    assert resolved.resolved_name == "江西省上饶市铅山县葛仙村度假区"
    # 搜索提示来自目的地自身（上饶），不是用户位置
    assert "上海" not in (amap.calls[0] or "")


def test_uncached_destination_without_amap_keeps_user_input():
    """高德无候选时保留用户原词，不得套用任何推断行政区。"""
    with client:
        db = SessionLocal()
        try:
            resolved = asyncio.run(
                GeoTrustService(db).resolve_destination(
                    "某个偏远小镇", "去某个偏远小镇玩两天", amap=None, user_location="上海市松江区"
                )
            )
        finally:
            db.close()
    assert resolved.resolved_name == "某个偏远小镇"
    assert "上海" not in resolved.resolved_name


def test_intent_fallback_extracts_beijing_trip_and_budget():
    intent = LlmService()._fallback_intent(
        "我想要在11月份去北京旅行，两人预算3000元，为我规划旅行攻略。"
    )
    assert intent["destination"] == "北京"
    assert intent["people"] == 2
    assert intent["budget"] == 3000


def test_resources_seeded():
    with client:
        db = SessionLocal()
        resource = None
        old_open_time_json = None
        try:
            resource = db.query(Resource).filter(Resource.village_id == 1).first()
            assert resource is not None
            old_open_time_json = resource.open_time_json
            resource.open_time_json = None
            db.commit()
            response = client.get("/api/villages/1/resources")
            assert response.status_code == 200
            assert len(response.json()) >= 3
            assert all(isinstance(row["open_time_json"], dict) for row in response.json())
        finally:
            if resource is not None:
                resource.open_time_json = old_open_time_json
                db.commit()
            db.close()


def test_agent_generates_itinerary():
    with client:
        response = client.post(
            "/api/agent/chat",
            headers=auth_headers("user"),
            json={
                "message": "周末两个人去东勤村玩一天，预算600元，希望体验非遗和滨江风光，步行不要太多",
                "guest_id": "pytest_guest",
                "village_id": 1,
            },
        )
    assert response.status_code == 200
    data = response.json()
    assert data["session_id"] > 0
    assert data["itinerary_id"] is not None
    assert data["answer"].strip()


def test_travel_recommendation_followups_enter_planning_branch():
    agent = XiangjianAgent.__new__(XiangjianAgent)
    assert agent._needs_itinerary("推荐一个比较火的，人流量适中的")
    assert agent._needs_itinerary("那上海青浦附近")
    assert agent._needs_itinerary("杭州周边古村落，慢节奏一点")


def test_inquiry_and_admin_overview():
    with client:
        inquiry_response = client.post(
            "/api/inquiries",
            json={
                "village_id": 1,
                "resource_id": 1,
                "guest_id": "pytest_guest",
                "visitor_name": "测试游客",
                "preferred_time": "本周六上午",
                "people_count": 2,
                "message": "想咨询泊舟里手作体验",
            },
        )
        overview_response = client.get("/api/admin/overview?village_id=1", headers=auth_headers("admin"))
    assert inquiry_response.status_code == 200
    assert inquiry_response.json()["status"] == "submitted"
    assert overview_response.status_code == 200
    assert overview_response.json()["inquiry_count"] >= 1
    assert overview_response.json()["merchant_count"] >= 1


def test_closed_resource_is_excluded_from_plan():
    with client:
        close_response = client.patch(
            "/api/merchant/resources/1/availability",
            json={"status": "closed", "capacity": 20, "remaining": 0, "note": "测试关闭"},
            headers=auth_headers("merchant", merchant_id=1),
        )
        plan_response = client.post(
            "/api/itineraries/generate",
            headers=auth_headers("user"),
            json={
                "village_id": 1,
                "destination": "上海市松江区叶榭镇东勤村",
                "days": 1,
                "people": 2,
                "budget": 600,
                "interests": ["非遗", "滨江"],
            },
        )
        client.patch(
            "/api/merchant/resources/1/availability",
            json={"status": "requires_confirmation", "capacity": 20, "remaining": 12, "note": "体验活动需经营者确认具体场次"},
            headers=auth_headers("merchant", merchant_id=1),
        )
    assert close_response.status_code == 200
    assert plan_response.status_code == 200
    planned_names = [item["place_name"] for item in plan_response.json()["items"]]
    assert "泊舟里·造物集" not in planned_names


def test_role_guard_for_management_api():
    with client:
        forbidden = client.get("/api/admin/overview?village_id=1")
        allowed = client.get("/api/admin/overview?village_id=1", headers=auth_headers("admin"))
    assert forbidden.status_code == 403
    assert allowed.status_code == 200


def test_auth_login_and_profile_overview():
    account = create_real_account("admin")
    with client:
        login = client.post("/api/auth/login", json={"username": account["username"], "password": account["password"]})
        profile = client.get("/api/profile/overview?guest_id=pytest_guest")
    assert login.status_code == 200
    assert login.json()["role"] == "admin"
    assert profile.status_code == 200
    assert "recent_sessions" in profile.json()


def test_user_register_and_login():
    username = f"user_{uuid4().hex[:8]}"
    password = TEST_PASSWORD
    with client:
        registered = client.post("/api/auth/register", json={"username": username, "password": password, "name": "测试游客"})
        login = client.post("/api/auth/login", json={"username": username, "password": password})

    assert registered.status_code == 200
    assert registered.json()["role"] == "user"
    assert registered.json()["roles"] == ["user"]
    assert login.status_code == 200
    assert login.json()["username"] == username


def test_merchant_isolation_for_resources_and_inquiries():
    with client:
        admin_resources = client.get("/api/merchant/resources?village_id=1", headers=auth_headers("admin")).json()
        merchant_account = create_real_account("merchant", merchant_id=1)
        merchant_login = client.post("/api/auth/login", json={"username": merchant_account["username"], "password": merchant_account["password"]})
        merchant_headers = {"Authorization": f"Bearer {merchant_login.json()['access_token']}"}
        merchant_resources = client.get("/api/merchant/resources?village_id=1", headers=merchant_headers)
        own_resource = next(item for item in admin_resources if item["merchant_id"] == 1)
        other_resource = next(item for item in admin_resources if item["merchant_id"] not in (None, 1))

        own_inquiry = client.post(
            "/api/inquiries",
            json={"village_id": 1, "resource_id": own_resource["id"], "guest_id": "merchant_scope_own", "message": "本商户咨询"},
        )
        other_inquiry = client.post(
            "/api/inquiries",
            json={"village_id": 1, "resource_id": other_resource["id"], "guest_id": "merchant_scope_other", "message": "其他商户咨询"},
        )
        merchant_inquiries = client.get("/api/inquiries?village_id=1", headers=merchant_headers)
        forbidden_update = client.patch(
            f"/api/merchant/resources/{other_resource['id']}/availability",
            json={"status": "closed", "capacity": 0, "remaining": 0, "note": "越权测试"},
            headers=merchant_headers,
        )

    assert merchant_login.status_code == 200
    assert merchant_login.json()["merchant_id"] == 1
    assert merchant_resources.status_code == 200
    assert merchant_resources.json()
    assert all(item["merchant_id"] == 1 for item in merchant_resources.json())
    assert own_inquiry.status_code == 200
    assert own_inquiry.json()["merchant_id"] == 1
    assert other_inquiry.status_code == 200
    assert other_inquiry.json()["merchant_id"] == other_resource["merchant_id"]
    assert merchant_inquiries.status_code == 200
    assert any(item["id"] == own_inquiry.json()["id"] for item in merchant_inquiries.json())
    assert all(item["merchant_id"] == 1 for item in merchant_inquiries.json())
    assert forbidden_update.status_code == 403


def test_admin_can_reassign_resource_and_audit_it():
    with client:
        headers = auth_headers("admin")
        resources = client.get("/api/merchant/resources?village_id=1", headers=headers).json()
        target = next(item for item in resources if item["name"] == "夜榭听舟村咖")
        original_merchant_id = target["merchant_id"]

        reassign = client.patch(f"/api/admin/resources/{target['id']}/merchant", json={"merchant_ids": [1]}, headers=headers)
        merchant_account = create_real_account("merchant", merchant_id=1)
        merchant_login = client.post("/api/auth/login", json={"username": merchant_account["username"], "password": merchant_account["password"]})
        merchant_headers = {"Authorization": f"Bearer {merchant_login.json()['access_token']}"}
        merchant_resources = client.get("/api/merchant/resources?village_id=1", headers=merchant_headers)
        audit_logs = client.get("/api/admin/audit-logs", headers=headers)
        restore = client.patch(
            f"/api/admin/resources/{target['id']}/merchant",
            json={"merchant_ids": [original_merchant_id]},
            headers=headers,
        )

    assert reassign.status_code == 200
    assert reassign.json()["merchant_ids"] == [1]
    assert merchant_resources.status_code == 200
    assert any(item["id"] == target["id"] for item in merchant_resources.json())
    assert audit_logs.status_code == 200
    assert any(item["action"] == "resource.assign_merchant" for item in audit_logs.json())
    assert restore.status_code == 200
    assert restore.json()["merchant_ids"] == [original_merchant_id]


def test_admin_can_manage_user_account_and_merchant_member():
    username = f"merchant_{uuid4().hex[:8]}"
    password = "start123"
    new_password = "reset123"
    with client:
        headers = auth_headers("admin")
        created = client.post(
            "/api/admin/users",
            json={
                "username": username,
                "password": password,
                "role": "merchant",
                "name": "测试经营者",
                "merchant_id": 2,
            },
            headers=headers,
        )
        user_id = created.json()["id"]
        login_before_reset = client.post("/api/auth/login", json={"username": username, "password": password})
        reset = client.post(f"/api/admin/users/{user_id}/password", json={"password": new_password}, headers=headers)
        login_after_reset = client.post("/api/auth/login", json={"username": username, "password": new_password})
        unbind = client.put(f"/api/admin/users/{user_id}/merchant-member", json={"merchant_id": None}, headers=headers)
        disabled = client.patch(f"/api/admin/users/{user_id}", json={"status": "disabled"}, headers=headers)
        login_disabled = client.post("/api/auth/login", json={"username": username, "password": new_password})

    assert created.status_code == 200
    assert created.json()["merchant_id"] == 2
    assert login_before_reset.status_code == 200
    assert login_before_reset.json()["merchant_id"] == 2
    assert reset.status_code == 200
    assert login_after_reset.status_code == 200
    assert unbind.status_code == 200
    assert unbind.json()["merchant_id"] is None
    assert disabled.status_code == 200
    assert login_disabled.status_code == 401


def test_product_architecture_baseline_endpoints():
    with client:
        headers = auth_headers("user")
        dify_status = client.get("/api/integrations/dify/status")
        favorite = client.post(
            "/api/favorites",
            json={"target_type": "resource", "target_id": 1, "note": "泊舟里体验"},
            headers=headers,
        )
        favorites = client.get("/api/favorites", headers=headers)
        deleted = client.delete(f"/api/favorites/{favorite.json()['id']}", headers=headers)

    assert dify_status.status_code == 200
    assert dify_status.json()["integration_mode"] == "server_side_api"
    assert favorite.status_code == 200
    assert favorites.status_code == 200
    assert any(item["target_id"] == 1 for item in favorites.json())
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True


def test_route_plan_requires_login_and_uses_backend_amap_service(monkeypatch):
    async def fake_plan_route_legs_multi(self, points, mode="driving", city="", extra_modes=None):
        return {
            "status": "ok",
            "provider": "amap",
            "mode": mode,
            "legs": [
                {
                    "status": "ok",
                    "from_name": points[0]["name"],
                    "to_name": points[1]["name"],
                    "distance_meters": 1200,
                    "duration_seconds": 600,
                    "polyline": "121.1,31.1;121.2,31.2",
                    "options": [{"mode": mode, "distance_meters": 1200, "duration_seconds": 600, "duration_minutes": 10, "cost": 0}],
                }
            ],
            "total_distance_meters": 1200,
            "total_duration_seconds": 600,
            "total_duration_minutes": 10,
        }

    monkeypatch.setattr("app.services.amap_service.AmapService.plan_route_legs_multi", fake_plan_route_legs_multi)
    payload = {
        "mode": "driving",
        "city": "上海市",
        "points": [
            {"name": "起点", "longitude": 121.1, "latitude": 31.1},
            {"name": "终点", "longitude": 121.2, "latitude": 31.2},
        ],
    }

    with client:
        forbidden = client.post("/api/map/route", json=payload)
        ok = client.post("/api/map/route", json=payload, headers=auth_headers("user"))

    assert forbidden.status_code == 403
    assert ok.status_code == 200
    assert ok.json()["total_duration_seconds"] == 600
    assert ok.json()["legs"][0]["polyline"]


def test_algorithm_lab_runs_reproducible_baselines():
    payload = {
        "name": "pytest 算法实验",
        "random_seed": 7,
        "algorithms": ["baseline_greedy_cost", "culture_aware_v0"],
        "request": {
            "village_id": 1,
            "days": 1,
            "people": 2,
            "budget": 600,
            "interests": ["非遗", "滨江", "美食"],
            "transport": "driving",
            "max_items": 4,
        },
    }
    with client:
        headers = auth_headers("admin")
        scenarios = client.get("/api/admin/algorithm-lab/scenarios", headers=headers)
        quality = client.get("/api/admin/algorithm-lab/data-quality?village_id=1", headers=headers)
        created = client.post("/api/admin/algorithm-lab/experiments", json=payload, headers=headers)
        listed = client.get("/api/admin/algorithm-lab/experiments?limit=5", headers=headers)
        exported = client.get(f"/api/admin/algorithm-lab/experiments/{created.json()['id']}/export", headers=headers)
        exported_csv = client.get(f"/api/admin/algorithm-lab/experiments/{created.json()['id']}/export.csv", headers=headers)

    assert scenarios.status_code == 200
    assert quality.status_code == 200
    assert "coordinate_coverage_ratio" in quality.json()
    assert "issues" in quality.json()
    assert created.status_code == 200
    data = created.json()
    assert data["runs"]
    assert {run["algorithm_key"] for run in data["runs"]} == {"baseline_greedy_cost", "culture_aware_v0"}
    for run in data["runs"]:
        assert "hard_constraint_satisfied" in run["metrics_json"]
        assert run["metrics_json"]["candidate_count"] >= run["metrics_json"]["resource_count"]
        assert run["trace_json"]["kind"] == "selection_log"
    assert listed.status_code == 200
    assert any(item["id"] == data["id"] for item in listed.json())
    assert exported.status_code == 200
    assert exported.json()["experiment"]["id"] == data["id"]
    assert exported_csv.status_code == 200
    assert "algorithm_key" in exported_csv.text
    assert "place_name" in exported_csv.text


def test_algorithm_lab_respects_activity_slot_capacity():
    base_payload = {
        "name": "pytest 场次约束基准",
        "random_seed": 23,
        "algorithms": ["culture_aware_v0"],
        "request": {
            "village_id": 1,
            "days": 1,
            "people": 2,
            "budget": 600,
            "interests": ["非遗", "滨江", "美食"],
            "transport": "driving",
            "max_items": 4,
        },
    }
    with client:
        headers = auth_headers("admin")
        baseline = client.post("/api/admin/algorithm-lab/experiments", json=base_payload, headers=headers)

    assert baseline.status_code == 200
    baseline_items = baseline.json()["runs"][0]["items"]
    assert baseline_items
    blocked_resource_id = baseline_items[0]["resource_id"]

    db = SessionLocal()
    try:
        db.query(ActivitySlot).filter(
            ActivitySlot.resource_id == blocked_resource_id,
            ActivitySlot.slot_date == "2026-10-20",
        ).delete()
        db.add(
            ActivitySlot(
                resource_id=blocked_resource_id,
                slot_date="2026-10-20",
                start_time="09:00",
                end_time="11:00",
                capacity=2,
                remaining=0,
                status="full",
                note="pytest 满员场次",
            )
        )
        db.commit()
    finally:
        db.close()

    constrained_payload = {
        **base_payload,
        "name": "pytest 场次约束过滤",
        "request": {**base_payload["request"], "travel_date": "2026-10-20"},
    }
    with client:
        constrained = client.post("/api/admin/algorithm-lab/experiments", json=constrained_payload, headers=headers)

    assert constrained.status_code == 200
    run = constrained.json()["runs"][0]
    selected_ids = [item["resource_id"] for item in run["items"]]
    assert blocked_resource_id not in selected_ids
    assert "slot_usage_ratio" in run["metrics_json"]


def test_algorithm_lab_respects_structured_open_time_window():
    base_payload = {
        "name": "pytest 时间窗基准",
        "random_seed": 29,
        "algorithms": ["culture_aware_v0"],
        "request": {
            "village_id": 1,
            "days": 1,
            "people": 2,
            "budget": 600,
            "interests": ["非遗", "滨江", "美食"],
            "transport": "driving",
            "max_items": 4,
        },
    }
    with client:
        headers = auth_headers("admin")
        baseline = client.post("/api/admin/algorithm-lab/experiments", json=base_payload, headers=headers)

    assert baseline.status_code == 200
    baseline_items = baseline.json()["runs"][0]["items"]
    assert baseline_items
    blocked_resource_id = baseline_items[0]["resource_id"]

    db = SessionLocal()
    try:
        resource = db.get(Resource, blocked_resource_id)
        assert resource is not None
        old_open_time_json = resource.open_time_json
        old_open_time = resource.open_time
        resource.open_time = ""
        resource.open_time_json = {"periods": [{"start": "09:00", "end": "09:10"}]}
        db.commit()
    finally:
        db.close()

    with client:
        constrained = client.post("/api/admin/algorithm-lab/experiments", json={**base_payload, "name": "pytest 时间窗过滤"}, headers=headers)

    db = SessionLocal()
    try:
        resource = db.get(Resource, blocked_resource_id)
        resource.open_time = old_open_time
        resource.open_time_json = old_open_time_json
        db.commit()
    finally:
        db.close()

    assert constrained.status_code == 200
    run = constrained.json()["runs"][0]
    selected_ids = [item["resource_id"] for item in run["items"]]
    assert blocked_resource_id not in selected_ids
    assert "time_window_coverage_ratio" in run["metrics_json"]


def test_algorithm_lab_route_schedule_checks_time_windows(monkeypatch):
    async def fake_plan_route_legs(self, points, mode="driving", city=""):
        return {
            "status": "ok",
            "provider": "amap",
            "mode": mode,
            "legs": [
                {
                    "status": "ok",
                    "from_index": index,
                    "to_index": index + 1,
                    "duration_seconds": 3600,
                    "distance_meters": 1000,
                    "from_name": points[index]["name"],
                    "to_name": points[index + 1]["name"],
                }
                for index in range(max(0, len(points) - 1))
            ],
            "total_distance_meters": max(0, len(points) - 1) * 1000,
            "total_duration_seconds": max(0, len(points) - 1) * 3600,
            "total_duration_minutes": max(0, len(points) - 1) * 60,
        }

    monkeypatch.setattr("app.services.amap_service.AmapService.plan_route_legs", fake_plan_route_legs)
    base_payload = {
        "name": "pytest 路线排程基准",
        "random_seed": 31,
        "algorithms": ["culture_aware_v0"],
        "request": {
            "village_id": 1,
            "days": 1,
            "people": 2,
            "budget": 600,
            "interests": ["非遗", "滨江", "美食"],
            "transport": "driving",
            "max_items": 4,
        },
    }
    with client:
        headers = auth_headers("admin")
        baseline = client.post("/api/admin/algorithm-lab/experiments", json=base_payload, headers=headers)

    assert baseline.status_code == 200
    selected = baseline.json()["runs"][0]["items"][:2]
    assert len(selected) >= 2
    original: dict[int, dict] = {}
    db = SessionLocal()
    try:
        for index, item in enumerate(selected):
            resource = db.get(Resource, item["resource_id"])
            assert resource is not None
            original[resource.id] = {
                "open_time": resource.open_time,
                "open_time_json": resource.open_time_json,
                "duration_minutes": resource.duration_minutes,
                "longitude": resource.longitude,
                "latitude": resource.latitude,
            }
            resource.open_time = ""
            resource.open_time_json = {"periods": [{"start": "09:00", "end": "10:00"}]}
            resource.duration_minutes = 45
            resource.longitude = 121.0 + index / 100
            resource.latitude = 31.0 + index / 100
        db.commit()
    finally:
        db.close()

    payload = {**base_payload, "name": "pytest 路线排程校验", "use_route_planning": True}
    with client:
        response = client.post("/api/admin/algorithm-lab/experiments", json=payload, headers=headers)

    db = SessionLocal()
    try:
        for rid, values in original.items():
            resource = db.get(Resource, rid)
            resource.open_time = values["open_time"]
            resource.open_time_json = values["open_time_json"]
            resource.duration_minutes = values["duration_minutes"]
            resource.longitude = values["longitude"]
            resource.latitude = values["latitude"]
        db.commit()
    finally:
        db.close()

    assert response.status_code == 200
    run = response.json()["runs"][0]
    assert run["metrics_json"]["schedule_feasible"] is False
    assert run["metrics_json"]["schedule_violation_count"] >= 1
    assert run["metrics_json"]["hard_constraint_satisfied"] is False
    assert run["route_summary_json"]["schedule_report"]["violations"]


def test_experiment_without_time_windows_is_hard_satisfied_and_not_schedule_failed():
    """未配置时间窗时：排程应为 not_checked（不判违规），hard_constraint_satisfied 为 True，而非被误判成失败。"""
    payload = {
        "name": "pytest 无时间窗硬约束",
        "random_seed": 7,
        "algorithms": ["baseline_greedy_cost", "culture_aware_v0"],
        "use_route_planning": False,
        "request": {"village_id": 1, "days": 1, "people": 2, "budget": 800, "interests": ["非遗"], "max_items": 4},
    }
    with client:
        response = client.post("/api/admin/algorithm-lab/experiments", json=payload, headers=auth_headers("admin"))
    assert response.status_code == 200
    runs = {run["algorithm_key"]: run for run in response.json()["runs"]}
    for run in runs.values():
        metrics = run["metrics_json"]
        assert metrics["hard_constraint_satisfied"] is True
        assert metrics["schedule_feasible"] == "not_checked"
        assert metrics["schedule_violation_count"] == 0
    # 基线按成本优先：其总花费不应高于文化感知方案
    assert runs["baseline_greedy_cost"]["metrics_json"]["total_cost"] <= runs["culture_aware_v0"]["metrics_json"]["total_cost"]


def test_schedule_aware_algorithm_orders_by_time_window():
    db = SessionLocal()
    try:
        resources = db.query(Resource).filter(Resource.village_id == 1).order_by(Resource.id.asc()).limit(2).all()
        assert len(resources) == 2
        late, early = resources
        late.open_time_json = {"periods": [{"start": "11:00", "end": "12:30"}]}
        early.open_time_json = {"periods": [{"start": "09:00", "end": "10:30"}]}
        late.duration_minutes = 30
        early.duration_minutes = 30
        service = AlgorithmExperimentService(db)
        ordered = service._order_by_time_window(
            [
                Candidate(resource=late, availability=None, slot=None, interest_score=1, feasible=True, violations=[]),
                Candidate(resource=early, availability=None, slot=None, interest_score=1, feasible=True, violations=[]),
            ]
        )
    finally:
        db.close()

    assert [candidate.resource.id for candidate in ordered] == [early.id, late.id]


def test_standard_constraint_baseline_orders_by_window_and_cost():
    db = SessionLocal()
    try:
        resources = db.query(Resource).filter(Resource.village_id == 1).order_by(Resource.id.asc()).limit(3).all()
        assert len(resources) == 3
        late_low_cost, early_high_cost, early_low_cost = resources
        late_low_cost.open_time_json = {"periods": [{"start": "11:00", "end": "12:30"}]}
        early_high_cost.open_time_json = {"periods": [{"start": "09:00", "end": "10:30"}]}
        early_low_cost.open_time_json = {"periods": [{"start": "09:00", "end": "10:30"}]}
        late_low_cost.estimated_cost = 1
        early_high_cost.estimated_cost = 80
        early_low_cost.estimated_cost = 20
        service = AlgorithmExperimentService(db)
        ordered = service._ordered_candidates(
            "standard_constraint_v0",
            [
                Candidate(resource=late_low_cost, availability=None, slot=None, interest_score=1, feasible=True, violations=[]),
                Candidate(resource=early_high_cost, availability=None, slot=None, interest_score=1, feasible=True, violations=[]),
                Candidate(resource=early_low_cost, availability=None, slot=None, interest_score=1, feasible=True, violations=[]),
            ],
            random.Random(1),
        )
    finally:
        db.close()

    assert [candidate.resource.id for candidate in ordered] == [early_low_cost.id, early_high_cost.id, late_low_cost.id]


def test_algorithm_lab_replan_scenario_blocks_resource():
    payload = {
        "name": "pytest 动态重规划",
        "random_seed": 11,
        "request": {
            "village_id": 1,
            "days": 1,
            "people": 2,
            "budget": 600,
            "interests": ["非遗", "滨江", "美食"],
            "transport": "driving",
            "max_items": 4,
        },
    }
    with client:
        response = client.post("/api/admin/algorithm-lab/replan-scenarios", json=payload, headers=auth_headers("admin"))

    assert response.status_code == 200
    runs = response.json()["runs"]
    original = next(run for run in runs if run["algorithm_key"] == "original_culture_aware_v0")
    replanned = next(run for run in runs if run["algorithm_key"] == "replan_min_perturbation_v0")
    blocked_id = response.json()["config_json"]["event"]["resource_id"]
    replanned_ids = [item["resource_id"] for item in replanned["items"]]
    assert blocked_id not in replanned_ids
    assert replanned["metrics_json"]["replan_success"] is True
    assert "preserved_resource_ratio" in replanned["metrics_json"]
    assert original["items"]


def test_algorithm_lab_ablation_scenario_contains_expected_variants():
    payload = {
        "name": "pytest 消融实验",
        "random_seed": 17,
        "request": {
            "village_id": 1,
            "days": 1,
            "people": 2,
            "budget": 600,
            "interests": ["非遗", "滨江", "美食"],
            "transport": "driving",
            "max_items": 4,
        },
    }
    with client:
        response = client.post("/api/admin/algorithm-lab/ablation-scenarios", json=payload, headers=auth_headers("admin"))

    assert response.status_code == 200
    data = response.json()
    keys = {run["algorithm_key"] for run in data["runs"]}
    assert {
        "baseline_greedy_cost",
        "culture_without_culture",
        "culture_aware_v0",
        "symbiosis_without_balance",
        "symbiosis_v0",
    }.issubset(keys)
    assert data["config_json"]["ablation_design"]["culture_effect"] == ["culture_without_culture", "culture_aware_v0"]
    for run in data["runs"]:
        assert "culture_score_avg" in run["metrics_json"]
        assert "local_benefit_avg" in run["metrics_json"]


def test_algorithm_lab_data_quality_repair_tools(monkeypatch):
    async def fake_search_place(self, keywords: str, city: str = ""):
        return (121.321, 30.987)

    monkeypatch.setattr("app.services.amap_service.AmapService.search_place", fake_search_place)
    db = SessionLocal()
    try:
        resource = db.query(Resource).filter(Resource.village_id == 1).first()
        assert resource is not None
        resource.longitude = 0
        resource.latitude = 0
        resource.open_time = "09:00-17:30"
        resource.open_time_json = {}
        db.commit()
        resource_id = resource.id
    finally:
        db.close()

    with client:
        headers = auth_headers("admin")
        dry = client.post("/api/admin/algorithm-lab/data-quality/repair-coordinates", json={"village_id": 1, "limit": 1, "dry_run": True}, headers=headers)
        fixed = client.post("/api/admin/algorithm-lab/data-quality/repair-coordinates", json={"village_id": 1, "limit": 1, "dry_run": False}, headers=headers)
        structured = client.post("/api/admin/algorithm-lab/data-quality/structure-open-times", json={"village_id": 1, "dry_run": False}, headers=headers)

    assert dry.status_code == 200
    assert dry.json()["matched"] >= 1
    assert dry.json()["updated"] == 0
    assert fixed.status_code == 200
    assert fixed.json()["updated"] >= 1
    assert structured.status_code == 200
    assert structured.json()["updated"] >= 1

    db = SessionLocal()
    try:
        refreshed = db.get(Resource, resource_id)
        assert refreshed.longitude == 121.321
        assert refreshed.open_time_json["periods"][0]["start"] == "09:00"
    finally:
        db.close()


def test_activity_slots_can_be_managed_by_admin():
    with client:
        headers = auth_headers("admin")
        created = client.post(
            "/api/merchant/resources/1/slots",
            json={
                "slot_date": "2026-10-20",
                "start_time": "09:00",
                "end_time": "11:00",
                "capacity": 12,
                "remaining": 8,
                "status": "open",
                "note": "pytest 场次",
            },
            headers=headers,
        )
        slots = client.get("/api/merchant/resources/1/slots", headers=headers)
        quality = client.get("/api/admin/algorithm-lab/data-quality?village_id=1", headers=headers)

    assert created.status_code == 200
    assert created.json()["remaining"] == 8
    assert slots.status_code == 200
    assert any(item["id"] == created.json()["id"] for item in slots.json())
    assert quality.status_code == 200
    assert "slot_configured_ratio" in quality.json()


def test_create_itinerary_from_structured_guide_stops():
    guide = """
    # 上海松江一日游

    09:30 / 广富林文化遗址 / 建议 2 小时
    11:30 / 知也禅寺 / 建议 1 小时

    ===STOPS===
    Day1 | 时间 | 地点名 | 一句话说明
    Day1 | 09:30 | 广富林文化遗址 | 上海之根，史前文化遗址
    Day1 | 11:30 | 知也禅寺 | 仿唐风格寺院
    Day1 | 13:00 | 社区早点铺 | 泛称应跳过
    ===END===
    """
    with client:
        response = client.post(
            "/api/itineraries/from-guide",
            headers=auth_headers("user"),
            json={
                "guide_text": guide,
                "destination": "上海市松江区",
                "title": "上海松江行程",
            },
        )

    assert response.status_code == 200
    names = [item["place_name"] for item in response.json()["items"]]
    assert names == ["广富林文化遗址", "知也禅寺"]



def test_structured_stops_prefers_last_complete_block():
    """攻略正文里提到标记字样时，必须取最后一个完整的 STOPS/END 块（真实 Dify 输出同构）。"""
    text = (
        "攻略结构里会使用“===STOPS===”和“===END===”标记。\n\n"
        "===STOPS===\n"
        "Day1 | 09:00 | 景点 | 南湖书院 | 安徽省 | 黄山市 | 黟县 | 宏村镇 | 南湖书院 | 是 | 书院文化\n"
        "Day1 | 10:30 | 景点 | 月沼 | 安徽省 | 黄山市 | 黟县 | 宏村镇 | 月沼 | 是 | 水系景观\n"
        "===END===\n"
    )
    stops = parse_structured_stops(text)
    assert [s["place_name"] for s in stops] == ["南湖书院", "月沼"]


def test_extracted_stops_normalize_chinese_keys():
    """兼容大模型返回中文键名/中文布尔值，避免合法 JSON 被整体丢弃。"""
    from app.services.llm_service import normalize_extracted_stops

    stops = normalize_extracted_stops(
        {
            "景点点位": [
                {
                    "天数": "Day2",
                    "时间": "08:00",
                    "名称": "碧山村",
                    "类型": "村落",
                    "地址": "安徽省黄山市黟县碧阳镇",
                    "定位关键词": "碧山村",
                    "是否核心": "否",
                    "说明": "慢逛",
                }
            ]
        }
    )
    assert len(stops) == 1
    assert stops[0]["place_name"] == "碧山村"
    assert stops[0]["day"] == 2
    assert stops[0]["include_in_route"] is False


def test_luotian_vr_api_and_coordinate_integrity():
    """罗田村 VR：四个场景、热点、已核实坐标与未核实 NULL 必须同时正确。"""
    with client:
        search = client.get("/api/villages/search", params={"keyword": "罗田"})
        assert search.status_code == 200
        luotian = next((row for row in search.json() if row["name"] == "罗田村"), None)
        assert luotian is not None
        assert luotian["vr_enabled"] is True
        village_id = luotian["id"]

        response = client.get(f"/api/vr/villages/{village_id}")
        assert response.status_code == 200
        data = response.json()
        assert data["village"]["name"] == "罗田村"
        assert data["config"]["vr_enabled"] is True
        assert {scene["scene_key"] for scene in data["scenes"]} == {
            "luotian-aerial",
            "luotian-front-street",
            "luotian-shi-dafu-di",
            "luotian-watchtower",
        }
        assert len(data["spots"]) == 7

        spots = {spot["name"]: spot for spot in data["spots"]}
        assert spots["罗田世大夫第"]["longitude"] == 115.608735
        assert spots["罗田世大夫第"]["latitude"] == 28.74856
        assert spots["罗田世大夫第"]["verification_status"] == "verified"
        assert spots["千年古樟"]["amap_poi_id"] == "B0FFKF2DS8"
        for pending_name in ("罗田前街", "罗田横街", "罗田后街", "更楼", "绣花楼"):
            assert spots[pending_name]["longitude"] is None
            assert spots[pending_name]["latitude"] is None
            assert spots[pending_name]["verification_status"] == "pending"
        # 景区中心点不能被复制成村内建筑坐标。
        assert not any(spot["longitude"] == 115.602528 for spot in data["spots"])

        aerial = next(scene for scene in data["scenes"] if scene["scene_key"] == "luotian-aerial")
        assert len(aerial["hotspots"]) >= 3
        nav_labels = {hotspot["label"] for hotspot in aerial["hotspots"]}
        assert {"进入前街", "世大夫第", "更楼"}.issubset(nav_labels)
        assert all(hotspot["position_x"] is not None for hotspot in aerial["hotspots"])
        assert all(hotspot["yaw"] is None for hotspot in aerial["hotspots"])

        scene = client.get(f"/api/vr/villages/{village_id}/scenes/luotian-shi-dafu-di")
        assert scene.status_code == 200
        scene_data = scene.json()
        assert scene_data["longitude"] == 115.608735
        hotspots = client.get(f"/api/vr/scenes/{scene_data['id']}/hotspots")
        assert hotspots.status_code == 200
        assert len(hotspots.json()) >= 2

        verified = client.get(f"/api/vr/villages/{village_id}/spots", params={"verified_only": True})
        assert verified.status_code == 200
        assert {spot["name"] for spot in verified.json()} == {"罗田世大夫第", "千年古樟"}

        # 重复播种不得生成重复场景/景点。
        from app.services.vr_seed_service import ensure_luotian_vr_seed

        db = SessionLocal()
        try:
            ensure_luotian_vr_seed(db)
            db.commit()
            assert db.query(VrScene).filter(VrScene.village_id == village_id).count() == 4
            assert db.query(ScenicSpot).filter(ScenicSpot.village_id == village_id).count() == 7
        finally:
            db.close()


def test_guide_references_publication_and_exact_matching():
    from app.models import Village, CommunityPost
    from app.api.guide_references import _images
    with client:
        headers = auth_headers("user")
        assert client.post("/api/agent/place-references", json={"text": "测试村落"}).status_code == 401
        db = SessionLocal()
        ids, post_ids = [], []
        try:
            for province in ("甲省", "乙省"):
                row = Village(name="参考同名村", province=province, cover_image_url="/uploads/reference.jpg")
                db.add(row)
                db.flush()
                ids.append(row.id)
            for status in ("published", "draft", "withdrawn"):
                row = CommunityPost(title=status, destination="参考同名村", content=status, status=status, cover_image_url=f"/uploads/{status}.jpg")
                db.add(row)
                db.flush()
                post_ids.append(row.id)
            db.commit()
            def lookup(text):
                response = client.post("/api/agent/place-references", headers=headers, json={"text": text})
                assert response.status_code == 200
                return response.json()["references"]
            assert lookup("13:00 参考同名村") == []
            rows = lookup("甲省旅行 13:00 参考同名村")
            assert {r["region"] for r in rows} == {"甲省"}
            assert any(r["kind"] == "community" for r in rows)
            assert not any("draft.jpg" in image or "withdrawn.jpg" in image for r in rows for image in r["images"])
            assert all("request_json" not in r and "user_id" not in r for r in rows)
            db.get(CommunityPost, post_ids[0]).status = "withdrawn"
            db.commit()
            assert not any(r["kind"] == "community" for r in lookup("甲省旅行 参考同名村"))
            assert lookup("不存在的景点") == []
            assert lookup("无关正文\n### 参考来源\n参考同名村") == []
            assert _images(["javascript:alert(1)", "//evil.test/x", "https://[", "/uploads/a.jpg", "/uploads/a.jpg"]) == ["/uploads/a.jpg"]
        finally:
            db.query(CommunityPost).filter(CommunityPost.id.in_(post_ids)).delete(synchronize_session=False)
            db.query(Village).filter(Village.id.in_(ids)).delete(synchronize_session=False)
            db.commit()
            db.close()


def test_guide_references_excludes_forged_and_hidden_itinerary_points():
    from app.models import ChatSession, CommunityPost, Itinerary, ItineraryItem
    with client:
        owner = create_real_account("user")
        other = create_real_account("user")
        headers = auth_headers("user")
        with SessionLocal() as db:
            session = ChatSession(guest_id=f"user:{owner['id']}")
            db.add(session)
            db.flush()
            trip = Itinerary(session_id=session.id, village_id=1, title="公开测试行程", status="draft")
            db.add(trip)
            db.flush()
            db.add_all([
                ItineraryItem(itinerary_id=trip.id, place_name="图片公开景点", day=1, order_no=1, meta_json={"images": ["/uploads/public-point.jpg"], "region": "测试省", "private_note": "不输出"}),
                ItineraryItem(itinerary_id=trip.id, place_name="图片隐藏景点", day=1, order_no=2, meta_json={"images": ["/uploads/hidden.jpg"], "show_in_community": False}),
            ])
            post = CommunityPost(user_id=owner["id"], title="公开图文", itinerary_id=trip.id, status="published", content="作者公开的正文")
            forged = CommunityPost(user_id=other["id"], title="伪造关联", itinerary_id=trip.id, status="published")
            standalone = CommunityPost(title="独立景点游记", destination="图片独立景点", status="published", cover_image_url="/uploads/standalone.jpg")
            db.add_all([post, forged, standalone])
            db.commit()
            rows = client.post("/api/agent/place-references", headers=headers, json={"text": "图片公开景点 图片隐藏景点 图片独立景点"}).json()["references"]
            assert {row["name"] for row in rows} == {"图片公开景点", "图片独立景点"}
            assert not any(row["id"] == forged.id for row in rows)
            assert "private_note" not in str(rows)
            assert next(row for row in rows if row["name"] == "图片公开景点")["region"] == "测试省"
            for row in (post, forged, standalone):
                db.delete(row)
            db.query(ItineraryItem).filter_by(itinerary_id=trip.id).delete(synchronize_session=False)
            db.delete(trip)
            db.delete(session)
            db.commit()


def test_luotian_seed_preserves_real_panorama_config():
    """接入真实全景后，启动种子不得覆盖 render_mode / 初始朝向 / 全景热点 yaw-pitch。"""
    from app.services.vr_seed_service import ensure_luotian_vr_seed

    with client:
        db = SessionLocal()
        try:
            scene = db.query(VrScene).filter(VrScene.scene_key == "luotian-front-street").first()
            assert scene is not None
            hotspot = scene.hotspots[0]
            old_scene = (
                scene.panorama_url,
                scene.render_mode,
                scene.initial_yaw,
                scene.initial_pitch,
                scene.is_demo,
            )
            old_hotspot = (hotspot.yaw, hotspot.pitch, hotspot.position_x, hotspot.position_y, hotspot.position_z)
            scene.panorama_url = "/uploads/vr/luotian-front-street-test-pano.jpg"
            scene.render_mode = "panorama_360"
            scene.initial_yaw = 123.0
            scene.initial_pitch = -4.0
            scene.is_demo = False
            hotspot.yaw = 12.0
            hotspot.pitch = 3.0
            hotspot.position_x = None
            hotspot.position_y = None
            hotspot.position_z = None
            db.commit()

            ensure_luotian_vr_seed(db)
            db.commit()
            db.refresh(scene)
            db.refresh(hotspot)
            assert scene.panorama_url == "/uploads/vr/luotian-front-street-test-pano.jpg"
            assert scene.render_mode == "panorama_360"
            assert scene.initial_yaw == 123.0
            assert scene.initial_pitch == -4.0
            assert scene.is_demo is False
            assert hotspot.yaw == 12.0
            assert hotspot.pitch == 3.0
            assert hotspot.position_x is None
        finally:
            if "scene" in locals() and scene is not None:
                (
                    scene.panorama_url,
                    scene.render_mode,
                    scene.initial_yaw,
                    scene.initial_pitch,
                    scene.is_demo,
                ) = old_scene
                (
                    hotspot.yaw,
                    hotspot.pitch,
                    hotspot.position_x,
                    hotspot.position_y,
                    hotspot.position_z,
                ) = old_hotspot
                db.commit()
            db.close()

def test_hospitality_candidates_and_reference_merchant_projection():
    from app.models import Village, Merchant, ResourceMerchant, ActivityAvailability
    from app.services.travel_hospitality import hospitality_context, matched_resource
    with client:
        headers = auth_headers('user')
        with SessionLocal() as db:
            v = Village(name='用餐核验村', province='甲省', city='甲市', district='甲区')
            other = Village(name='其他目的地乙村', province='乙省', city='乙市')
            db.add_all([v,other]); db.flush()
            m = Merchant(village_id=v.id,name='核验餐宿商户',status='pending_contact',description='仅公开资料，尚未认证')
            db.add(m); db.flush()
            food = Resource(village_id=v.id,merchant_id=m.id,name='时光中餐厅(核验村店)',resource_type='food',verification_status='source_confirmed',open_time='午餐11:30–14:00',description='餐费未知',longitude=121.1,latitude=31.1)
            closed = Resource(village_id=v.id,name='已暂停餐厅',resource_type='food',verification_status='source_confirmed')
            foreign = Resource(village_id=other.id,name='乙村住宿',resource_type='homestay',verification_status='source_confirmed')
            db.add_all([food,closed,foreign]); db.flush()
            db.add(ResourceMerchant(resource_id=food.id,merchant_id=m.id))
            db.add(ActivityAvailability(resource_id=closed.id,status='closed'))
            db.commit()
            context = hospitality_context(db,v.name)
            assert food.name in context and closed.name not in context and foreign.name not in context
            assert matched_resource(db,'时光中餐厅',v.name).id == food.id
            assert matched_resource(db,'时光中餐厅',other.name) is None
            rows = client.post('/api/agent/place-references',headers=headers,json={'text': '甲省 用餐核验村\n12:00 午餐 时光中餐厅'}).json()['references']
            selected = next(r for r in rows if r['name']=='时光中餐厅')
            assert selected['resource_type']=='food' and selected['longitude']==121.1
            assert selected['merchants'][0]['name']==m.name
            assert selected['merchants'][0]['identity_verified'] is False
            assert not any(k in selected['merchants'][0] for k in ['username','password_hash','user_id','contact_name'])
            public = client.get(f'/api/villages/{v.id}/resources').json()
            assert next(r for r in public if r['id']==food.id)['merchant_names']==[m.name]
            db.query(ResourceMerchant).filter_by(resource_id=food.id).delete()
            db.query(ActivityAvailability).filter_by(resource_id=closed.id).delete()
            for row in [food,closed,foreign,m,v,other]: db.delete(row)
            db.commit()


def test_trip_people_accepts_normal_adult_and_child_wording():
    from app.agents.orchestrator import missing_key_trip_info
    for text in ['两天一夜，2位成人', '2天，三名游客', '一日游，2个大人1个小孩']:
        assert missing_key_trip_info(text) == []


def test_scoped_destination_name_matches_even_with_admin_prefix():
    from app.models import Village
    from app.services.destination_service import DestinationService
    with client, SessionLocal() as db:
        v=Village(name='核验区文化遗址',province='甲省',city='甲市',district='甲区')
        db.add(v); db.commit()
        term='甲省甲市甲区核验区文化遗址'
        assert DestinationService(db).resolve_village(term).id == v.id
        assert GeoTrustService(db)._match_villages(term)[0].id == v.id
        db.delete(v); db.commit()


def test_generated_meals_and_lodging_remain_draft_and_bind_business_resources():
    from app.models import ChatSession, Itinerary, Village
    from app.services.planning_service import PlanningService
    with client, SessionLocal() as db:
        v=Village(name='餐旅行程核验村'); db.add(v); db.flush()
        session=ChatSession(guest_id='user:hospitality-fixture'); db.add(session); db.flush()
        trip=Itinerary(session_id=session.id,village_id=v.id,status='draft',title='两天餐旅草稿')
        food=Resource(village_id=v.id,name='核验餐厅(村口店)',resource_type='food',verification_status='source_confirmed',longitude=121.2,latitude=31.1)
        hotel=Resource(village_id=v.id,name='核验客栈',resource_type='homestay',verification_status='source_confirmed',longitude=121.21,latitude=31.11)
        db.add_all([trip,food,hotel]); db.flush()
        planner=PlanningService(db)
        planner.apply_guide_stops(trip,[{'day':1,'arrival_time':'12:00','place_name':'核验餐厅','point_type':'餐厅'}, {'day':1,'arrival_time':'18:00','place_name':'核验客栈','point_type':'住宿'}, {'day':2,'arrival_time':'08:00','place_name':'未核实早餐区域','point_type':'补给'}],v.name)
        db.commit(); db.refresh(trip)
        assert trip.status=='draft' and not trip.map_url
        assert [i.resource_id for i in trip.items]==[food.id,hotel.id,None]
        assert [i.day for i in trip.items]==[1,1,2]
        assert all(i.reservation_status=='requires_confirmation' for i in trip.items[:2])
        assert trip.items[-1].longitude==0 and trip.items[-1].latitude==0
        assert trip.score_json['price_status']=='unknown'
        for item in list(trip.items): db.delete(item)
        for row in [trip,session,food,hotel,v]: db.delete(row)
        db.commit()


def test_merchant_default_resources_span_owned_destinations_without_cross_access():
    from app.models import Village, Merchant, ResourceMerchant
    with client, SessionLocal() as db:
        v=Village(name='跨目的地经营隔离村'); db.add(v); db.flush()
        a=Merchant(village_id=v.id,name='餐饮甲'); b=Merchant(village_id=v.id,name='住宿乙')
        db.add_all([a,b]); db.flush()
        r=Resource(village_id=v.id,merchant_id=a.id,name='甲餐厅',resource_type='food'); foreign=Resource(village_id=v.id,merchant_id=b.id,name='乙酒店',resource_type='homestay')
        db.add_all([r,foreign]); db.flush()
        db.add_all([ResourceMerchant(resource_id=r.id,merchant_id=a.id),ResourceMerchant(resource_id=foreign.id,merchant_id=b.id)]); db.commit()
        headers=auth_headers('merchant',merchant_id=a.id)
        response=client.get('/api/merchant/resources',headers=headers)
        assert response.status_code==200
        assert {item['id'] for item in response.json()}=={r.id}
        assert client.patch(f'/api/merchant/resources/{foreign.id}/availability',headers=headers,json={'status':'closed'}).status_code==403
        db.query(ResourceMerchant).filter(ResourceMerchant.resource_id.in_([r.id,foreign.id])).delete(synchronize_session=False)
        for row in [r,foreign,a,b]: db.delete(row)
        # The fixture account retains its own merchant membership; the test DB is isolated.
        db.commit()
