from collections import Counter

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from app.core.auth import current_actor, require_permissions, require_roles
from app.core.database import get_db
from app.core.security import hash_password
from app.models import ActivityAvailability, ChatSession, CultureDocument, Favorite, Inquiry, Itinerary, Menu, Merchant, MerchantMember, OperationAuditLog, Resource, ResourceMerchant, RoleMenu, SystemSetting, UserAccount, Village
from app.models import Permission, Role, RolePermission, UserRole
from app.schemas.common import (
    AdminOverview,
    AuditLogOut,
    MenuCreate,
    MenuUpdate,
    MerchantMemberUpdate,
    PasswordResetRequest,
    ResourceCreate,
    ResourceMerchantUpdate,
    ResourceOut,
    ResourceUpdate,
    RoleCreate,
    RoleMenuUpdate,
    RoleUpdate,
    SystemSettingUpdate,
    UserAccountCreate,
    UserAccountOut,
    UserAccountUpdate,
    VillageCreate,
    VillageOut,
    VillageUpdate,
)

router = APIRouter(prefix="/admin", tags=["admin"])
VALID_ROLES = {"user", "merchant", "admin"}


def _audit(db: Session, actor: dict, action: str, target_type: str, target_id: Optional[int], detail: dict) -> None:
    db.add(
        OperationAuditLog(
            actor_user_id=actor.get("user_id"),
            actor_role=actor["role"],
            action=action,
            target_type=target_type,
            target_id=target_id,
            detail_json=detail,
        )
    )


def _primary_role(roles: list[str]) -> str:
    if "admin" in roles:
        return "admin"
    if "merchant" in roles:
        return "merchant"
    return "user"


def _roles_for_user(db: Session, user_id: int) -> list[str]:
    rows = (
        db.query(Role.code)
        .join(UserRole, UserRole.role_id == Role.id)
        .filter(UserRole.user_id == user_id, UserRole.status == "active", Role.status == "active")
        .all()
    )
    return [row.code for row in rows] or ["user"]


def _set_role(db: Session, user: UserAccount, role_code: str, active: bool = True) -> None:
    role = db.query(Role).filter(Role.code == role_code, Role.status == "active").first()
    if not role:
        raise HTTPException(status_code=400, detail="role not initialized")
    existing = db.query(UserRole).filter(UserRole.user_id == user.id, UserRole.role_id == role.id).first()
    if existing:
        existing.status = "active" if active else "disabled"
    elif active:
        db.add(UserRole(user_id=user.id, role_id=role.id, status="active"))


def _set_exact_roles(db: Session, user: UserAccount, role_codes: list[str]) -> None:
    requested = set(role_codes) or {"user"}
    if not requested.issubset(VALID_ROLES):
        raise HTTPException(status_code=400, detail="invalid role")
    for role in db.query(Role).filter(Role.code.in_(VALID_ROLES)).all():
        _set_role(db, user, role.code, role.code in requested)
    user.role = _primary_role(list(requested))


def _user_out(db: Session, user: UserAccount) -> dict:
    roles = _roles_for_user(db, user.id)
    merchant_ids = [
        row.merchant_id
        for row in db.query(MerchantMember.merchant_id)
        .filter(MerchantMember.user_id == user.id, MerchantMember.status == "active")
        .order_by(MerchantMember.id.asc())
        .all()
    ]
    data = UserAccountOut.model_validate(user).model_dump()
    data["role"] = _primary_role(roles)
    data["roles"] = roles
    data["avatar_url"] = getattr(user, "avatar_url", "") or ""
    data["merchant_id"] = merchant_ids[0] if merchant_ids else None
    data["merchant_ids"] = merchant_ids
    return data


def _merge_merchants(db: Session, resource: Resource, merchant_ids: list[int]) -> None:
    """设置资源关联的商户集合（多对多）；merchant_id 保留首个作为兼容镜像。"""
    target = list(dict.fromkeys(merchant_ids))
    for mid in target:
        merchant = db.get(Merchant, mid)
        if not merchant:
            raise HTTPException(status_code=404, detail=f"商户 {mid} 不存在")
        if merchant.village_id != resource.village_id:
            raise HTTPException(status_code=400, detail="商户与资源必须属于同一村落/景区")
    db.query(ResourceMerchant).filter(ResourceMerchant.resource_id == resource.id).delete(synchronize_session=False)
    for mid in target:
        db.add(ResourceMerchant(resource_id=resource.id, merchant_id=mid))
    resource.merchant_id = target[0] if target else None
    # 咨询归属同步为首个商户（保持单一归属的既有语义）
    db.query(Inquiry).filter(Inquiry.resource_id == resource.id).update({"merchant_id": resource.merchant_id}, synchronize_session=False)


@router.get("/overview", response_model=AdminOverview, dependencies=[Depends(require_permissions("admin:workspace:view"))])
def overview(village_id: int = 1, db: Session = Depends(get_db)):
    resources = db.query(Resource).filter(Resource.village_id == village_id).all()
    availability_rows = db.query(ActivityAvailability).filter(
        ActivityAvailability.resource_id.in_([resource.id for resource in resources] or [0])
    ).all()
    type_counter = Counter(item.resource_type for item in resources)
    return AdminOverview(
        village_id=village_id,
        resource_count=len(resources),
        verified_resource_count=sum(1 for item in resources if item.verification_status in {"source_confirmed", "verified"}),
        merchant_count=db.query(Merchant).filter(Merchant.village_id == village_id).count(),
        inquiry_count=db.query(Inquiry).filter(Inquiry.village_id == village_id).count(),
        itinerary_count=db.query(Itinerary).filter(Itinerary.village_id == village_id).count(),
        chat_session_count=db.query(ChatSession).filter(ChatSession.village_id == village_id).count(),
        pending_inquiry_count=db.query(Inquiry).filter(Inquiry.village_id == village_id, Inquiry.status == "submitted").count(),
        closed_resource_count=sum(1 for item in availability_rows if item.status in {"closed", "paused", "full"}),
        top_resource_types=dict(type_counter),
    )


@router.get("/users", response_model=List[UserAccountOut], dependencies=[Depends(require_permissions("system:user:manage"))])
def list_users(db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    users = db.query(UserAccount).order_by(UserAccount.id.asc()).all()
    return [_user_out(db, user) for user in users]


@router.post("/users", response_model=UserAccountOut)
def create_user(request: UserAccountCreate, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("system:user:manage"))):
    username = request.username.strip()
    if len(username) < 3:
        raise HTTPException(status_code=400, detail="username must be at least 3 characters")
    if len(request.password) < 6:
        raise HTTPException(status_code=400, detail="password must be at least 6 characters")
    if request.role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail="invalid role")
    if request.status not in {"active", "disabled"}:
        raise HTTPException(status_code=400, detail="invalid status")
    if db.query(UserAccount).filter(UserAccount.username == username).first():
        raise HTTPException(status_code=409, detail="username already exists")
    if request.merchant_id is not None and not db.get(Merchant, request.merchant_id):
        raise HTTPException(status_code=404, detail="merchant not found")

    user = UserAccount(
        username=username,
        password_hash=hash_password(request.password),
        role=request.role,
        name=request.name.strip() or username,
        status=request.status,
    )
    db.add(user)
    db.flush()
    _set_role(db, user, "user", True)
    if request.role in {"merchant", "admin"}:
        _set_role(db, user, request.role, True)
    if request.role == "merchant" and request.merchant_id is not None:
        db.add(MerchantMember(user_id=user.id, merchant_id=request.merchant_id, role="owner", status="active"))
    _audit(db, actor, "user.create", "user", user.id, {"username": user.username, "role": user.role, "merchant_id": request.merchant_id})
    db.commit()
    db.refresh(user)
    return _user_out(db, user)


@router.patch("/users/{user_id}", response_model=UserAccountOut)
def update_user(
    user_id: int,
    request: UserAccountUpdate,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("system:user:manage")),
):
    user = db.get(UserAccount, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="user not found")
    before = {"role": user.role, "name": user.name, "status": user.status}
    if request.role is not None:
        if request.role not in VALID_ROLES:
            raise HTTPException(status_code=400, detail="invalid role")
        requested_roles = ["user"]
        if request.role in {"merchant", "admin"}:
            requested_roles.append(request.role)
        _set_exact_roles(db, user, requested_roles)
    if request.name is not None:
        user.name = request.name.strip()
    if request.status is not None:
        if request.status not in {"active", "disabled"}:
            raise HTTPException(status_code=400, detail="invalid status")
        user.status = request.status
    _audit(db, actor, "user.update", "user", user.id, {"before": before, "after": {"role": user.role, "name": user.name, "status": user.status}})
    db.commit()
    db.refresh(user)
    return _user_out(db, user)


@router.post("/users/{user_id}/password", response_model=UserAccountOut)
def reset_user_password(
    user_id: int,
    request: PasswordResetRequest,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("system:user:manage")),
):
    if len(request.password) < 6:
        raise HTTPException(status_code=400, detail="password must be at least 6 characters")
    user = db.get(UserAccount, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="user not found")
    user.password_hash = hash_password(request.password)
    _audit(db, actor, "user.reset_password", "user", user.id, {"username": user.username})
    db.commit()
    db.refresh(user)
    return _user_out(db, user)


@router.put("/users/{user_id}/merchant-member", response_model=UserAccountOut)
def update_merchant_member(
    user_id: int,
    request: MerchantMemberUpdate,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("system:user:manage")),
):
    """设置账号关联的经营商户（支持一个经营者关联多个商户）。"""
    user = db.get(UserAccount, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="user not found")
    target_ids = list(dict.fromkeys(request.merchant_ids))  # 去重保序
    for mid in target_ids:
        if not db.get(Merchant, mid):
            raise HTTPException(status_code=404, detail=f"merchant {mid} not found")
    before_members = [
        member.merchant_id for member in db.query(MerchantMember).filter(MerchantMember.user_id == user.id, MerchantMember.status == "active").all()
    ]
    # 先停用全部，再按目标集合启用/新增
    db.query(MerchantMember).filter(MerchantMember.user_id == user.id).update({"status": "disabled"}, synchronize_session=False)
    for mid in target_ids:
        existing = (
            db.query(MerchantMember)
            .filter(MerchantMember.user_id == user.id, MerchantMember.merchant_id == mid)
            .first()
        )
        if existing:
            existing.status = "active"
        else:
            db.add(MerchantMember(user_id=user.id, merchant_id=mid, role="owner", status="active"))
    if target_ids:
        _set_role(db, user, "user", True)
        _set_role(db, user, "merchant", True)
        if user.role != "admin":
            user.role = "merchant"
    else:
        has_active_member = db.query(MerchantMember).filter(MerchantMember.user_id == user.id, MerchantMember.status == "active").first()
        if not has_active_member and "admin" not in _roles_for_user(db, user.id):
            _set_role(db, user, "merchant", False)
            user.role = "user"
    _audit(db, actor, "user.assign_merchant", "user", user.id, {"before": before_members, "after": target_ids})
    db.commit()
    db.refresh(user)
    return _user_out(db, user)


@router.patch("/resources/{resource_id}/merchant", response_model=ResourceOut)
def update_resource_merchant(
    resource_id: int,
    request: ResourceMerchantUpdate,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("resource:manage")),
):
    resource = db.get(Resource, resource_id)
    if not resource:
        raise HTTPException(status_code=404, detail="resource not found")
    before = [rm.merchant_id for rm in db.query(ResourceMerchant).filter(ResourceMerchant.resource_id == resource.id).all()]
    _merge_merchants(db, resource, request.merchant_ids)
    _audit(db, actor, "resource.assign_merchant", "resource", resource.id, {"before": before, "after": request.merchant_ids, "resource_name": resource.name})
    db.commit()
    db.refresh(resource)
    return _resource_out(db, resource)


@router.get("/audit-logs", response_model=List[AuditLogOut], dependencies=[Depends(require_permissions("system:audit:view"))])
def list_audit_logs(db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    return db.query(OperationAuditLog).order_by(OperationAuditLog.created_at.desc()).limit(100).all()


@router.get("/villages", response_model=List[VillageOut], dependencies=[Depends(require_permissions("village:manage"))])
def list_villages_admin(db: Session = Depends(get_db)):
    return db.query(Village).order_by(Village.sort_order.asc(), Village.id.asc()).all()


@router.post("/villages", response_model=VillageOut)
def create_village(request: VillageCreate, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("village:manage"))):
    if db.query(Village).filter(Village.name == request.name).first():
        raise HTTPException(status_code=409, detail="村落名称已存在")
    village = Village(**request.model_dump())
    db.add(village)
    db.flush()
    _audit(db, actor, "village.create", "village", village.id, {"name": village.name})
    db.commit()
    db.refresh(village)
    return village


@router.patch("/villages/{village_id}", response_model=VillageOut)
def update_village(village_id: int, request: VillageUpdate, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("village:manage"))):
    village = db.get(Village, village_id)
    if not village:
        raise HTTPException(status_code=404, detail="village not found")
    changes = request.model_dump(exclude_unset=True)
    for key, value in changes.items():
        setattr(village, key, value)
    _audit(db, actor, "village.update", "village", village.id, {"fields": list(changes.keys())})
    db.commit()
    db.refresh(village)
    return village


@router.delete("/villages/{village_id}")
def delete_village(village_id: int, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("village:manage"))):
    village = db.get(Village, village_id)
    if not village:
        raise HTTPException(status_code=404, detail="village not found")
    if db.query(Resource).filter(Resource.village_id == village_id).count() > 0:
        raise HTTPException(status_code=400, detail="该村落下仍有资源，请先停用或迁移资源")
    _audit(db, actor, "village.delete", "village", village.id, {"name": village.name})
    db.delete(village)
    db.commit()
    return {"deleted": village_id}


@router.post("/resources/{resource_id}/enrich")
async def enrich_resource(resource_id: int, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("resource:manage"))):
    """用高德补全资源的详细地址与经纬度、用 AI 补全介绍。未配置 AI 时只补坐标。"""
    from app.core.config import get_settings
    from app.services.amap_service import AmapService
    from app.services.llm_service import LlmService

    resource = db.get(Resource, resource_id)
    if not resource:
        raise HTTPException(status_code=404, detail="resource not found")
    village = db.get(Village, resource.village_id)
    ctx = "".join(x for x in ((village.province, village.city, village.district, village.name) if village else ()) if x)

    amap = AmapService()
    coord = await amap.search_place(f"{ctx}{resource.name}", city=(village.city if village else "")) or await amap.geocode(f"{ctx}{resource.name}")
    if coord:
        resource.longitude, resource.latitude = coord
    if resource.longitude and resource.latitude:
        addr = await amap.reverse_geocode(resource.longitude, resource.latitude)
        if addr:
            resource.address = addr[:255]

    ai_enabled = _setting_bool(db, "ai_generate_enabled", True)
    generated = None
    if ai_enabled:
        generated = await LlmService().generate_place_intro(f"{ctx}{resource.name}", address=resource.address or "", existing=resource.description or "")
        if generated:
            resource.description = generated

    _audit(db, actor, "resource.enrich", "resource", resource.id, {"ai": bool(generated)})
    db.commit()
    db.refresh(resource)
    return {
        "id": resource.id,
        "address": resource.address,
        "longitude": resource.longitude,
        "latitude": resource.latitude,
        "description": resource.description,
        "ai_generated": bool(generated),
    }


def _setting_bool(db: Session, key: str, default: bool) -> bool:
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if not row:
        return default
    return str(row.value).strip().lower() in {"1", "true", "yes", "on", "是"}


@router.post("/resources/generate-descriptions")
async def generate_resource_descriptions(payload: dict, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("resource:manage"))):
    """批量用 Spark Lite 为资源生成介绍文案。

    payload: {"village_id": 可选; "only_missing": 默认 true; "scope": "village"|"all"}
    - scope=village 时按 village_id 过滤；scope=all 时生成「所有推荐景点」（不含村落本身）。
    """
    from app.services.llm_service import LlmService

    if not _setting_bool(db, "ai_generate_enabled", True):
        raise HTTPException(status_code=403, detail="AI 生成文案已在系统设置中关闭")

    scope = str(payload.get("scope") or ("village" if payload.get("village_id") else "all"))
    only_missing = payload.get("only_missing", False)
    query = db.query(Resource).filter(Resource.is_active == True)  # noqa: E712
    if scope == "village" and payload.get("village_id"):
        query = query.filter(Resource.village_id == int(payload["village_id"]))
    if only_missing:
        query = query.filter((Resource.description == "") | (Resource.description == None))  # noqa: E711
    resources = query.limit(200).all()

    llm = LlmService()
    updated = 0
    failed = 0
    for resource in resources:
        village = db.get(Village, resource.village_id)
        ctx = "".join(x for x in ((village.city, village.district, village.name) if village else ()) if x)
        text = await llm.generate_place_intro(
            f"{ctx}{resource.name}",
            address=resource.address or "",
            existing=resource.description or "",
        )
        if text:
            resource.description = text
            updated += 1
        else:
            failed += 1
    _audit(db, actor, "resource.generate_descriptions", "resource", 0, {"scope": scope, "updated": updated, "failed": failed})
    db.commit()
    return {"scope": scope, "candidates": len(resources), "updated": updated, "failed": failed}


@router.post("/villages/{village_id}/generate-descriptions")
async def generate_village_resource_descriptions(village_id: int, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("resource:manage"))):
    """为指定乡村下所有景点（不含村落）批量生成介绍文案（Spark Lite）。"""
    return await generate_resource_descriptions({"village_id": village_id, "scope": "village", "only_missing": False}, db=db, actor=actor)


@router.post("/villages/{village_id}/generate-intro")
async def generate_village_intro(village_id: int, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("village:manage"))):
    """为指定乡村重新生成村落简介（Spark Lite，参考原有简介与村内景点）。"""
    from app.services.llm_service import LlmService

    if not _setting_bool(db, "ai_generate_enabled", True):
        raise HTTPException(status_code=403, detail="AI 生成文案已在系统设置中关闭")
    village = db.get(Village, village_id)
    if not village:
        raise HTTPException(status_code=404, detail="village not found")
    ctx = "".join(x for x in (village.province, village.city, village.district, village.town, village.name) if x)
    names = [r.name for r in db.query(Resource).filter(Resource.village_id == village_id, Resource.is_active == True).limit(12).all()]  # noqa: E712
    text = await LlmService().generate_village_intro(ctx, existing=village.description or "", resource_names=names)
    if not text:
        raise HTTPException(status_code=502, detail="AI 生成失败，请稍后重试")
    village.description = text
    _audit(db, actor, "village.generate_intro", "village", village.id, {"length": len(text)})
    db.commit()
    db.refresh(village)
    return {"id": village.id, "description": village.description}


@router.get("/itineraries")
def list_all_itineraries(
    keyword: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("admin:workspace:view")),
):
    """管理端：全平台行程列表（不按用户过滤）。"""
    query = db.query(Itinerary).options(selectinload(Itinerary.items))
    if keyword:
        query = query.filter(Itinerary.title.contains(keyword))
    if status:
        query = query.filter(Itinerary.status == status)
    return query.order_by(Itinerary.created_at.desc()).limit(200).all()


@router.get("/stats/trips-daily")
def trips_daily(days: int = 90, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("admin:workspace:view"))):
    """管理端：行程生成的每日时间序列（真实数据；无数据返回空数组，不伪造曲线）。"""
    from datetime import date, timedelta

    items = db.query(Itinerary.created_at).all()
    counter = {}
    for (created,) in items:
        if created is None:
            continue
        key = created.date().isoformat()
        counter[key] = counter.get(key, 0) + 1
    today = date.today()
    series = []
    for i in range(days - 1, -1, -1):
        day = (today - timedelta(days=i)).isoformat()
        series.append({"date": day, "count": counter.get(day, 0)})
    return series


@router.get("/resources")
def list_all_resources(
    village_id: Optional[int] = None,
    verification_status: Optional[str] = None,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("resource:manage")),
):
    """管理端：全平台文旅资源列表（含可用状态）。"""
    query = db.query(Resource)
    if village_id:
        query = query.filter(Resource.village_id == village_id)
    if verification_status:
        query = query.filter(Resource.verification_status == verification_status)
    resources = query.order_by(Resource.updated_at.desc()).limit(300).all()
    avail = {
        row.resource_id: row
        for row in db.query(ActivityAvailability).filter(
            ActivityAvailability.resource_id.in_([r.id for r in resources] or [0])
        )
    }
    result = []
    for r in resources:
        data = ResourceOut.model_validate(r).model_dump()
        a = avail.get(r.id)
        if a:
            data.update({"availability_status": a.status, "capacity": a.capacity, "remaining": a.remaining, "availability_note": a.note})
        result.append(data)
    return result


@router.patch("/resources/{resource_id}/review")
def review_resource(
    resource_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("resource:manage")),
):
    """管理端：资源审核——更新核验状态（approve/reject/pending）。"""
    resource = db.get(Resource, resource_id)
    if not resource:
        raise HTTPException(status_code=404, detail="resource not found")
    status = payload.get("verification_status")
    if status not in {"pending", "source_confirmed", "pending_operation", "verified", "rejected"}:
        raise HTTPException(status_code=400, detail="invalid verification_status")
    before = resource.verification_status
    resource.verification_status = status
    _audit(db, actor, "resource.review", "resource", resource.id, {"before": before, "after": status})
    db.commit()
    db.refresh(resource)
    return ResourceOut.model_validate(resource).model_dump()


@router.get("/culture-documents")
def list_culture_documents(
    village_id: Optional[int] = None,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("ai:config:manage")),
):
    query = db.query(CultureDocument)
    if village_id:
        query = query.filter(CultureDocument.village_id == village_id)
    docs = query.order_by(CultureDocument.created_at.desc()).limit(300).all()
    villages = {v.id: v.name for v in db.query(Village).all()}
    return [
        {
            "id": d.id, "village_id": d.village_id, "village_name": villages.get(d.village_id, ""),
            "title": d.title, "content": d.content,
            "source_url": d.source_url, "review_status": d.review_status, "tags": d.tags or [],
            "created_at": d.created_at,
        }
        for d in docs
    ]


@router.post("/culture-documents/ai-draft")
async def ai_draft_culture_document(payload: dict, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("ai:config:manage"))):
    """用 Spark Lite 为指定村落的文档生成 Markdown 标题与正文草稿。

    受系统设置 ai_knowledge_write_enabled 控制；未开启时返回 403。
    """
    from app.services.llm_service import LlmService

    if not _setting_bool(db, "ai_knowledge_write_enabled", True):
        raise HTTPException(status_code=403, detail="「AI 帮我写」已在系统设置中关闭")
    village_id = payload.get("village_id")
    village = db.get(Village, village_id) if village_id else None
    if not village:
        raise HTTPException(status_code=404, detail="village not found")
    hint = (payload.get("hint") or "").strip()
    existing = (payload.get("existing") or "").strip()
    existing_title = (payload.get("existing_title") or "").strip()
    llm = LlmService()
    ctx = "".join(x for x in (village.province, village.city, village.district, village.name) if x)
    system = (
        "你是乡村文旅知识库编辑。为指定村落撰写一条文化知识文档。"
        "输出 Markdown 格式：第一行是一级标题（# 文档标题），随后 4~6 段介绍，"
        "可包含小标题与要点列表。内容聚焦该村落的历史文化、非遗、民俗、建筑与自然景观等，"
        "语言准确、客观、具体，越详细越好；不编造门票、电话、精确营业时间等易过期信息。"
        "如果提供了「已有内容」，须以其为事实依据进行扩写与补充，保留其中已有信息，不要与它矛盾。"
        "不要输出解释或前后缀，只输出 Markdown 正文。"
    )
    user = f"村落：{ctx}" + (f"\n补充要求：{hint}" if hint else "")
    if existing_title:
        user += f"\n当前标题：{existing_title}"
    if existing:
        user += f"\n\n【已有内容，请在其基础上扩写】：\n{existing[:1500]}"
    text = await llm._spark_chat(system, user, max_tokens=4096)
    if not text:
        text = await llm._deepseek_chat(system, user, max_tokens=4096)
    if not text:
        raise HTTPException(status_code=502, detail="AI 生成失败，请稍后重试")
    first = text.strip().splitlines()[0] if text.strip() else ""
    title = first.lstrip("# ").strip()[:120] if first.startswith("#") else f"{village.name}文化知识"
    _audit(db, actor, "culture_document.ai_draft", "village", village.id, {"title": title})
    db.commit()
    return {"title": title, "content": text.strip()}


@router.post("/culture-documents")
def create_culture_document(payload: dict, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("ai:config:manage"))):
    title = (payload.get("title") or "").strip()
    village_id = payload.get("village_id")
    if not title or not village_id:
        raise HTTPException(status_code=400, detail="title and village_id are required")
    if not db.get(Village, village_id):
        raise HTTPException(status_code=404, detail="village not found")
    doc = CultureDocument(
        village_id=village_id,
        title=title,
        content=payload.get("content") or "",
        source_url=payload.get("source_url") or "",
        review_status=payload.get("review_status") or "pending",
        tags=payload.get("tags") or [],
    )
    db.add(doc)
    db.flush()
    _audit(db, actor, "culture_document.create", "culture_document", doc.id, {"title": doc.title})
    db.commit()
    db.refresh(doc)
    return {"id": doc.id, "title": doc.title, "review_status": doc.review_status}


@router.patch("/culture-documents/{doc_id}")
def update_culture_document(doc_id: int, payload: dict, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("ai:config:manage"))):
    doc = db.get(CultureDocument, doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="document not found")
    for key in ("title", "content", "source_url", "review_status", "tags"):
        if key in payload:
            setattr(doc, key, payload[key])
    _audit(db, actor, "culture_document.update", "culture_document", doc.id, {"fields": list(payload.keys())})
    db.commit()
    db.refresh(doc)
    return {"id": doc.id, "title": doc.title, "review_status": doc.review_status}


@router.delete("/culture-documents/{doc_id}")
def delete_culture_document(doc_id: int, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("ai:config:manage"))):
    doc = db.get(CultureDocument, doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="document not found")
    _audit(db, actor, "culture_document.delete", "culture_document", doc.id, {"title": doc.title})
    db.delete(doc)
    db.commit()
    return {"deleted": doc_id}


@router.get("/stats/dashboard")
def stats_dashboard(db: Session = Depends(get_db), actor: dict = Depends(require_permissions("admin:workspace:view"))):
    """可视化大屏：真实业务统计（无数据即为 0，不伪造）。"""
    from datetime import date, timedelta

    villages = db.query(Village).all()
    total_resources = db.query(Resource).count()
    verified = db.query(Resource).filter(Resource.verification_status.in_(["source_confirmed", "verified"])).count()
    merchants = db.query(Merchant).count()
    users = db.query(UserAccount).count()
    trips = db.query(Itinerary).count()
    map_ready = db.query(Itinerary).filter(Itinerary.map_url != "").count()
    # 成功率口径：只看「真正发起过生成」的行程——成功/失败都记录在 map_exports。
    # 从未点击生成的草稿不计入分母（不算失败）。
    from app.models import MapExport

    export_ok = db.query(MapExport).filter(MapExport.status == "ok").count()
    export_failed = db.query(MapExport).filter(MapExport.status == "failed").count()
    # 历史地图（记录机制上线前生成）没有导出记录，但事实上已成功生成，计入成功
    export_ok = max(export_ok, map_ready)
    export_total = export_ok + export_failed
    map_success_rate = round(export_ok / export_total, 3) if export_total else 1.0
    map_attempted = export_total
    sessions = db.query(ChatSession).filter(ChatSession.deleted_at.is_(None)).count()
    inquiries = db.query(Inquiry).count()
    pending_inquiries = db.query(Inquiry).filter(Inquiry.status == "submitted").count()
    pending_resources = db.query(Resource).filter(Resource.verification_status == "pending").count()

    province_counter: dict[str, int] = {}
    for v in villages:
        if v.province:
            province_counter[v.province] = province_counter.get(v.province, 0) + 1

    trips_by_day = {}
    for (created,) in db.query(Itinerary.created_at).all():
        if created:
            trips_by_day[created.date().isoformat()] = trips_by_day.get(created.date().isoformat(), 0) + 1
    today = date.today()
    trip_series = [
        {"date": (today - timedelta(days=i)).isoformat(), "count": trips_by_day.get((today - timedelta(days=i)).isoformat(), 0)}
        for i in range(89, -1, -1)
    ]

    # —— 更丰富的分析维度 ——
    from app.models import CommunityPost, ItineraryItem

    # 资源类型分布
    resource_type_counter: dict[str, int] = {}
    for (rtype,) in db.query(Resource.resource_type).all():
        key = rtype or "other"
        resource_type_counter[key] = resource_type_counter.get(key, 0) + 1

    # 核验状态分布
    verify_counter: dict[str, int] = {}
    for (vs,) in db.query(Resource.verification_status).all():
        key = vs or "pending"
        verify_counter[key] = verify_counter.get(key, 0) + 1

    # 行程天数分布（每个行程取最大 day）
    itinerary_days: dict[int, int] = {}
    for (iid, day) in db.query(ItineraryItem.itinerary_id, ItineraryItem.day).all():
        itinerary_days[iid] = max(itinerary_days.get(iid, 0), day or 1)
    day_counter: dict[str, int] = {}
    for d in itinerary_days.values():
        key = f"{min(d, 7)}{'+' if d >= 7 else ''}天"
        day_counter[key] = day_counter.get(key, 0) + 1
    day_distribution = [{"name": k, "value": v} for k, v in sorted(day_counter.items(), key=lambda x: int(x[0].replace("+", "").replace("天", "")))]

    # 社区内容
    published_posts = db.query(CommunityPost).filter(CommunityPost.status == "published").count()
    total_likes = db.query(func.coalesce(func.sum(CommunityPost.like_count), 0)).scalar() or 0
    total_collects = db.query(func.coalesce(func.sum(CommunityPost.collect_count), 0)).scalar() or 0

    # 用户角色分布
    role_counter: dict[str, int] = {}
    for (role,) in db.query(UserAccount.role).all():
        key = role or "user"
        role_counter[key] = role_counter.get(key, 0) + 1

    # 热门目的地（按收藏数）
    fav_by_village: dict[int, int] = {}
    for (tid,) in db.query(Favorite.target_id).filter(Favorite.target_type == "village").all():
        fav_by_village[tid] = fav_by_village.get(tid, 0) + 1
    village_names = {v.id: v.name for v in villages}
    hot_villages = sorted(
        [{"name": village_names.get(vid, ""), "value": n} for vid, n in fav_by_village.items() if village_names.get(vid)],
        key=lambda x: -x["value"],
    )[:8]

    return {
        "village_count": len(villages),
        "province_distribution": province_counter,
        "resource_count": total_resources,
        "verified_resource_count": verified,
        "pending_resource_count": pending_resources,
        "merchant_count": merchants,
        "user_count": users,
        "itinerary_count": trips,
        "map_ready_count": map_ready,
        "map_attempted_count": map_attempted,
        "map_failed_count": export_failed,
        "map_success_rate": map_success_rate,
        "resource_type_distribution": resource_type_counter,
        "verify_distribution": verify_counter,
        "day_distribution": day_distribution,
        "community_post_count": published_posts,
        "community_like_count": int(total_likes),
        "community_collect_count": int(total_collects),
        "role_distribution": role_counter,
        "hot_villages": hot_villages,
        "chat_session_count": sessions,
        "inquiry_count": inquiries,
        "pending_inquiry_count": pending_inquiries,
        "trip_series": trip_series,
    }


@router.get("/merchants")
def list_all_merchants(db: Session = Depends(get_db), actor: dict = Depends(require_permissions("merchant:manage"))):
    """管理端：全平台经营主体。"""
    rows = db.query(Merchant).order_by(Merchant.id.asc()).all()
    return [
        {
            "id": m.id, "village_id": m.village_id, "name": m.name,
            "merchant_type": getattr(m, "merchant_type", ""), "status": getattr(m, "status", ""),
            "description": getattr(m, "description", ""),
        }
        for m in rows
    ]


# —— 菜单管理 ——
@router.get("/menus")
def list_menus(db: Session = Depends(get_db), actor: dict = Depends(require_permissions("system:permission:manage"))):
    rows = db.query(Menu).order_by(Menu.order_no.asc(), Menu.id.asc()).all()
    return [
        {
            "id": m.id, "parent_id": m.parent_id, "name": m.name, "menu_type": m.menu_type,
            "icon": m.icon, "path": m.path, "permission_code": m.permission_code,
            "order_no": m.order_no, "visible": m.visible, "status": m.status,
        }
        for m in rows
    ]


@router.post("/menus")
def create_menu(payload: MenuCreate, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("system:permission:manage"))):
    menu = Menu(**payload.model_dump())
    db.add(menu)
    db.flush()
    _audit(db, actor, "menu.create", "menu", menu.id, {"name": menu.name})
    db.commit()
    db.refresh(menu)
    return {"id": menu.id, "name": menu.name}


@router.patch("/menus/{menu_id}")
def update_menu(menu_id: int, payload: MenuUpdate, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("system:permission:manage"))):
    menu = db.get(Menu, menu_id)
    if not menu:
        raise HTTPException(status_code=404, detail="menu not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(menu, k, v)
    _audit(db, actor, "menu.update", "menu", menu.id, payload.model_dump(exclude_unset=True))
    db.commit()
    return {"id": menu.id, "name": menu.name}


@router.delete("/menus/{menu_id}")
def delete_menu(menu_id: int, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("system:permission:manage"))):
    menu = db.get(Menu, menu_id)
    if not menu:
        raise HTTPException(status_code=404, detail="menu not found")
    if db.query(Menu).filter(Menu.parent_id == menu_id).count() > 0:
        raise HTTPException(status_code=400, detail="请先删除子菜单")
    db.query(RoleMenu).filter(RoleMenu.menu_id == menu_id).delete(synchronize_session=False)
    _audit(db, actor, "menu.delete", "menu", menu_id, {"name": menu.name})
    db.delete(menu)
    db.commit()
    return {"deleted": menu_id}


# —— 角色管理 ——
@router.get("/roles")
def list_roles(db: Session = Depends(get_db), actor: dict = Depends(require_permissions("system:role:manage"))):
    roles = db.query(Role).order_by(Role.id.asc()).all()
    result = []
    for r in roles:
        menu_ids = [rm.menu_id for rm in db.query(RoleMenu).filter(RoleMenu.role_id == r.id).all()]
        perm_ids = [rp.permission_id for rp in db.query(RolePermission).filter(RolePermission.role_id == r.id).all()]
        user_count = db.query(UserRole).filter(UserRole.role_id == r.id, UserRole.status == "active").count()
        result.append({
            "id": r.id, "code": r.code, "name": r.name, "description": r.description,
            "status": r.status, "menu_ids": menu_ids, "permission_ids": perm_ids, "user_count": user_count,
        })
    return result


@router.post("/roles")
def create_role(payload: RoleCreate, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("system:role:manage"))):
    if db.query(Role).filter(Role.code == payload.code).first():
        raise HTTPException(status_code=409, detail="role code already exists")
    role = Role(code=payload.code, name=payload.name, description=payload.description, status="active")
    db.add(role)
    db.flush()
    _audit(db, actor, "role.create", "role", role.id, {"code": role.code})
    db.commit()
    return {"id": role.id, "code": role.code, "name": role.name}


@router.patch("/roles/{role_id}")
def update_role(role_id: int, payload: RoleUpdate, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("system:role:manage"))):
    role = db.get(Role, role_id)
    if not role:
        raise HTTPException(status_code=404, detail="role not found")
    if role.code == "admin" and payload.status == "disabled":
        raise HTTPException(status_code=400, detail="cannot disable admin role")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(role, k, v)
    _audit(db, actor, "role.update", "role", role.id, payload.model_dump(exclude_unset=True))
    db.commit()
    return {"id": role.id, "name": role.name}


@router.put("/roles/{role_id}/grants")
def set_role_grants(role_id: int, payload: RoleMenuUpdate, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("system:role:manage"))):
    """为角色分配菜单可见权限与操作权限。"""
    role = db.get(Role, role_id)
    if not role:
        raise HTTPException(status_code=404, detail="role not found")
    db.query(RoleMenu).filter(RoleMenu.role_id == role_id).delete(synchronize_session=False)
    for mid in payload.menu_ids:
        if db.get(Menu, mid):
            db.add(RoleMenu(role_id=role_id, menu_id=mid))
    db.query(RolePermission).filter(RolePermission.role_id == role_id).delete(synchronize_session=False)
    for pid in payload.permission_ids:
        if db.get(Permission, pid):
            db.add(RolePermission(role_id=role_id, permission_id=pid))
    _audit(db, actor, "role.grant", "role", role_id, {"menus": len(payload.menu_ids), "perms": len(payload.permission_ids)})
    db.commit()
    return {"ok": True}


@router.get("/permissions")
def list_permissions(db: Session = Depends(get_db), actor: dict = Depends(require_permissions("system:role:manage"))):
    rows = db.query(Permission).order_by(Permission.module.asc(), Permission.id.asc()).all()
    return [{"id": p.id, "code": p.code, "name": p.name, "module": p.module} for p in rows]


@router.get("/menus/my")
def my_menus(db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """当前用户可见菜单（按角色授权过滤）。任意已登录用户可读，未授权则返回空。"""
    user_id = actor.get("user_id")
    if not user_id:
        return []
    role_ids = [
        ur.role_id
        for ur in db.query(UserRole).filter(UserRole.user_id == user_id, UserRole.status == "active").all()
    ]
    menu_ids = {rm.menu_id for rm in db.query(RoleMenu).filter(RoleMenu.role_id.in_(role_ids or [-1])).all()}
    rows = (
        db.query(Menu)
        .filter(Menu.status == "active", Menu.visible == True, Menu.id.in_(menu_ids or [-1]))
        .order_by(Menu.order_no.asc())
        .all()
    )
    return [
        {"id": m.id, "parent_id": m.parent_id, "name": m.name, "icon": m.icon, "path": m.path, "menu_type": m.menu_type, "order_no": m.order_no}
        for m in rows
    ]


# —— 村落/景区详情聚合 ——
def _resource_merchant_map(db: Session, resource_ids: list[int]) -> dict[int, list[dict]]:
    """批量取资源的多商户关联：resource_id -> [{id, name}]。"""
    if not resource_ids:
        return {}
    links = db.query(ResourceMerchant).filter(ResourceMerchant.resource_id.in_(resource_ids)).all()
    merchant_map = {m.id: m.name for m in db.query(Merchant).all()}
    result: dict[int, list[dict]] = {}
    for link in links:
        result.setdefault(link.resource_id, []).append({"id": link.merchant_id, "name": merchant_map.get(link.merchant_id, "")})
    return result


@router.get("/villages/{village_id}/detail")
def village_detail(village_id: int, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("village:manage"))):
    village = db.get(Village, village_id)
    if not village:
        raise HTTPException(status_code=404, detail="village not found")
    resources = db.query(Resource).filter(Resource.village_id == village_id).all()
    merchants = db.query(Merchant).filter(Merchant.village_id == village_id).all()
    rmap = _resource_merchant_map(db, [r.id for r in resources])
    return {
        "village": VillageOut.model_validate(village).model_dump(),
        "resources": [
            {
                "id": r.id, "name": r.name, "resource_type": r.resource_type,
                "description": r.description, "cover_image_url": r.cover_image_url,
                "images": r.images or [],
                "verification_status": r.verification_status, "is_active": r.is_active,
                "merchant_id": r.merchant_id,
                "merchant_ids": [mm["id"] for mm in rmap.get(r.id, [])],
                "merchant_names": [mm["name"] for mm in rmap.get(r.id, [])],
                "merchant_name": (rmap.get(r.id) or [{}])[0].get("name", ""),
                "longitude": r.longitude, "latitude": r.latitude, "amap_poi_id": r.amap_poi_id,
                "estimated_cost": r.estimated_cost, "duration_minutes": r.duration_minutes,
            }
            for r in resources
        ],
        "merchants": [
            {"id": m.id, "name": m.name, "merchant_type": m.merchant_type, "status": m.status, "description": m.description}
            for m in merchants
        ],
    }


@router.get("/resources-detail")
def resource_list_detail(
    village_id: Optional[int] = None,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("resource:manage")),
):
    """资源列表（带村名/商户名，供中文展示）。"""
    query = db.query(Resource)
    if village_id:
        query = query.filter(Resource.village_id == village_id)
    resources = query.order_by(Resource.updated_at.desc()).limit(300).all()
    village_map = {v.id: v.name for v in db.query(Village).all()}
    rmap = _resource_merchant_map(db, [r.id for r in resources])
    return [
        {
            "id": r.id, "name": r.name, "resource_type": r.resource_type,
            "description": r.description, "cover_image_url": r.cover_image_url,
            "images": r.images or [],
            "village_id": r.village_id,
            "village_name": village_map.get(r.village_id, "未关联"),
            "merchant_id": r.merchant_id,
            "merchant_ids": [mm["id"] for mm in rmap.get(r.id, [])],
            "merchant_names": [mm["name"] for mm in rmap.get(r.id, [])],
            "verification_status": r.verification_status, "is_active": r.is_active,
            "longitude": r.longitude, "latitude": r.latitude, "amap_poi_id": r.amap_poi_id,
            "estimated_cost": r.estimated_cost, "duration_minutes": r.duration_minutes,
            "updated_at": r.updated_at,
        }
        for r in resources
    ]


@router.get("/resources/{resource_id}/detail")
def resource_detail(resource_id: int, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("resource:manage"))):
    resource = db.get(Resource, resource_id)
    if not resource:
        raise HTTPException(status_code=404, detail="resource not found")
    village = db.get(Village, resource.village_id)
    availability = db.query(ActivityAvailability).filter(ActivityAvailability.resource_id == resource_id).first()
    data = ResourceOut.model_validate(resource).model_dump()
    if availability:
        data.update(
            {
                "availability_status": availability.status,
                "capacity": availability.capacity,
                "remaining": availability.remaining,
                "availability_note": availability.note,
            }
        )
    rmap = _resource_merchant_map(db, [resource_id]).get(resource_id, [])
    data["merchant_ids"] = [mm["id"] for mm in rmap]
    data["merchant_names"] = [mm["name"] for mm in rmap]
    merchants = []
    for mm in rmap:
        m = db.get(Merchant, mm["id"])
        if m:
            merchants.append({"id": m.id, "name": m.name, "merchant_type": m.merchant_type, "status": m.status, "description": m.description})
    return {
        "resource": data,
        "village": VillageOut.model_validate(village).model_dump() if village else None,
        "merchants": merchants,
    }


# —— 文旅资源 CRUD ——
def _resource_out(db: Session, resource: Resource) -> dict:
    """资源响应，附带多商户 id 与名称，便于中文展示。"""
    ids = [rm.merchant_id for rm in db.query(ResourceMerchant).filter(ResourceMerchant.resource_id == resource.id).all()]
    names = []
    for mid in ids:
        merchant = db.get(Merchant, mid)
        if merchant:
            names.append(merchant.name)
    data = ResourceOut.model_validate(resource).model_dump()
    data["merchant_ids"] = ids
    data["merchant_names"] = names
    return data


@router.post("/resources", response_model=ResourceOut)
def create_resource(request: ResourceCreate, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("resource:manage"))):
    if not db.get(Village, request.village_id):
        raise HTTPException(status_code=404, detail="村落/景区不存在")
    payload = request.model_dump()
    merchant_ids = payload.pop("merchant_ids", [])
    resource = Resource(**payload)
    db.add(resource)
    db.flush()
    if merchant_ids:
        _merge_merchants(db, resource, merchant_ids)
    _audit(db, actor, "resource.create", "resource", resource.id, {"name": resource.name})
    db.commit()
    db.refresh(resource)
    return _resource_out(db, resource)


@router.patch("/resources/{resource_id}", response_model=ResourceOut)
def update_resource(resource_id: int, request: ResourceUpdate, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("resource:manage"))):
    resource = db.get(Resource, resource_id)
    if not resource:
        raise HTTPException(status_code=404, detail="resource not found")
    changes = request.model_dump(exclude_unset=True)
    if "village_id" in changes and not db.get(Village, changes["village_id"]):
        raise HTTPException(status_code=404, detail="村落/景区不存在")
    merchant_ids = changes.pop("merchant_ids", None)
    for key, value in changes.items():
        setattr(resource, key, value)
    if merchant_ids is not None:
        _merge_merchants(db, resource, merchant_ids)
    _audit(db, actor, "resource.update", "resource", resource.id, {"fields": list(changes.keys()), "name": resource.name})
    db.commit()
    db.refresh(resource)
    return _resource_out(db, resource)


@router.delete("/resources/{resource_id}")
def delete_resource(resource_id: int, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("resource:manage"))):
    resource = db.get(Resource, resource_id)
    if not resource:
        raise HTTPException(status_code=404, detail="resource not found")
    db.query(Inquiry).filter(Inquiry.resource_id == resource_id).update({"resource_id": None}, synchronize_session=False)
    db.query(ActivityAvailability).filter(ActivityAvailability.resource_id == resource_id).delete(synchronize_session=False)
    db.query(ResourceMerchant).filter(ResourceMerchant.resource_id == resource_id).delete(synchronize_session=False)
    _audit(db, actor, "resource.delete", "resource", resource_id, {"name": resource.name})
    db.delete(resource)
    db.commit()
    return {"deleted": resource_id}


# —— 系统设置 ——
@router.get("/settings", dependencies=[Depends(require_permissions("system:setting:manage"))])
def list_settings(db: Session = Depends(get_db)):
    rows = (
        db.query(SystemSetting)
        .filter(SystemSetting.group != "secret")
        .order_by(SystemSetting.group.asc(), SystemSetting.id.asc())
        .all()
    )
    return [{"key": s.key, "value": s.value, "label": s.label, "group": s.group} for s in rows]


@router.get("/secrets", dependencies=[Depends(require_permissions("system:setting:manage"))])
def list_secret_configs(db: Session = Depends(get_db)):
    from app.services.secret_config_service import list_masked_configs

    return list_masked_configs(db)


@router.put("/secrets", dependencies=[Depends(require_permissions("system:setting:manage"))])
def save_secret_configs(
    payload: SystemSettingUpdate,
    db: Session = Depends(get_db),
    actor: dict = Depends(require_permissions("system:setting:manage")),
):
    from app.services.secret_config_service import list_masked_configs, update_secret_configs

    changed = update_secret_configs(db, payload.values)
    if changed:
        _audit(db, actor, "update_api_secrets", "system_secrets", None, {"changed_keys": changed})
        db.commit()
    return {"changed_keys": changed, "items": list_masked_configs(db)}


@router.put("/settings", dependencies=[Depends(require_permissions("system:setting:manage"))])
def update_settings(payload: SystemSettingUpdate, db: Session = Depends(get_db), actor: dict = Depends(require_permissions("system:setting:manage"))):
    updated = []
    for key, value in payload.values.items():
        setting = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        if setting:
            setting.value = value
            updated.append(key)
    _audit(db, actor, "system.setting.update", "system_setting", None, {"keys": updated})
    db.commit()
    return {"updated": updated}


