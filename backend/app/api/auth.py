from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.auth import create_token, current_actor
from app.core.database import get_db
from app.core.security import hash_password, verify_password
from app.models import MerchantMember, Permission, Role, RolePermission, UserAccount, UserRole
from app.schemas.common import ChangePasswordRequest, LoginRequest, LoginResponse, ProfileUpdateRequest, RegisterRequest

router = APIRouter(prefix="/auth", tags=["auth"])


def _primary_role(roles: list[str]) -> str:
    if "admin" in roles:
        return "admin"
    if "merchant" in roles:
        return "merchant"
    return "user"


def _account_roles(db: Session, user: UserAccount) -> list[str]:
    rows = (
        db.query(Role.code)
        .join(UserRole, UserRole.role_id == Role.id)
        .filter(UserRole.user_id == user.id, UserRole.status == "active", Role.status == "active")
        .all()
    )
    roles = [row.code for row in rows]
    if not roles:
        fallback = "user" if user.role in {"guest", "", None} else user.role
        role = db.query(Role).filter(Role.code == fallback, Role.status == "active").first()
        if role:
            db.add(UserRole(user_id=user.id, role_id=role.id, status="active"))
            db.flush()
            roles.append(role.code)
    return roles or ["user"]


def _role_permissions(db: Session, roles: list[str]) -> list[str]:
    rows = (
        db.query(Permission.code)
        .join(RolePermission, RolePermission.permission_id == Permission.id)
        .join(Role, Role.id == RolePermission.role_id)
        .filter(Role.code.in_(roles), Role.status == "active", Permission.status == "active")
        .distinct()
        .all()
    )
    return sorted(row.code for row in rows)


@router.post("/login", response_model=LoginResponse)
def login(request: LoginRequest, db: Session = Depends(get_db)):
    account = db.query(UserAccount).filter(UserAccount.username == request.username).first()
    if account and account.status == "active" and verify_password(request.password, account.password_hash):
        roles = _account_roles(db, account)
        permissions = _role_permissions(db, roles)
        merchant_ids = [
            row.merchant_id
            for row in db.query(MerchantMember.merchant_id)
            .filter(MerchantMember.user_id == account.id, MerchantMember.status == "active")
            .order_by(MerchantMember.id.asc())
            .all()
        ]
        merchant_id = merchant_ids[0] if merchant_ids else None
        role = _primary_role(roles)
        return LoginResponse(
            access_token=create_token(
                account.username,
                role,
                account.name,
                merchant_id=merchant_id,
                user_id=account.id,
                roles=roles,
                permissions=permissions,
                merchant_ids=merchant_ids,
            ),
            role=role,
            roles=roles,
            permissions=permissions,
            name=account.name,
            username=account.username,
            avatar_url=account.avatar_url or "",
            user_id=account.id,
            merchant_id=merchant_id,
            merchant_ids=merchant_ids,
        )
    raise HTTPException(status_code=401, detail="invalid username or password")


@router.post("/register", response_model=LoginResponse)
def register(request: RegisterRequest, db: Session = Depends(get_db)):
    username = request.username.strip()
    if len(username) < 3 or len(request.password) < 6:
        raise HTTPException(status_code=422, detail="username must be at least 3 chars and password at least 6 chars")
    if db.query(UserAccount).filter(UserAccount.username == username).first():
        raise HTTPException(status_code=409, detail="username already exists")

    account = UserAccount(
        username=username,
        password_hash=hash_password(request.password),
        role="user",
        name=request.name.strip() or username,
        status="active",
    )
    db.add(account)
    db.flush()
    user_role = db.query(Role).filter(Role.code == "user", Role.status == "active").first()
    if user_role:
        db.add(UserRole(user_id=account.id, role_id=user_role.id, status="active"))
    db.commit()
    db.refresh(account)
    roles = _account_roles(db, account)
    permissions = _role_permissions(db, roles)
    return LoginResponse(
        access_token=create_token(account.username, "user", account.name, user_id=account.id, roles=roles, permissions=permissions),
        role="user",
        roles=roles,
        permissions=permissions,
        name=account.name,
        username=account.username,
        avatar_url=account.avatar_url or "",
        user_id=account.id,
        merchant_id=None,
        merchant_ids=[],
    )


@router.get("/me")
def me(db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """当前登录账号资料（含头像）。"""
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="not authenticated")
    account = db.get(UserAccount, actor["user_id"])
    if not account:
        raise HTTPException(status_code=404, detail="account not found")
    roles = _account_roles(db, account)
    return {
        "id": account.id,
        "username": account.username,
        "name": account.name,
        "avatar_url": account.avatar_url or "",
        "role": _primary_role(roles),
        "roles": roles,
        "permissions": _role_permissions(db, roles),
        "status": account.status,
    }


@router.patch("/me")
def update_me(request: ProfileUpdateRequest, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """当前登录账号维护自己的昵称与头像。"""
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="not authenticated")
    account = db.get(UserAccount, actor["user_id"])
    if not account:
        raise HTTPException(status_code=404, detail="account not found")
    if request.name is not None:
        account.name = request.name.strip()
    if request.avatar_url is not None:
        account.avatar_url = request.avatar_url.strip()
    db.commit()
    db.refresh(account)
    return {"id": account.id, "name": account.name, "avatar_url": account.avatar_url or ""}


@router.post("/me/password")
def change_my_password(request: ChangePasswordRequest, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """当前登录账号修改自己的密码，需验证原密码。"""
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="not authenticated")
    account = db.get(UserAccount, actor["user_id"])
    if not account:
        raise HTTPException(status_code=404, detail="account not found")
    if not verify_password(request.old_password, account.password_hash):
        raise HTTPException(status_code=400, detail="原密码不正确")
    if len(request.new_password) < 6:
        raise HTTPException(status_code=400, detail="新密码至少 6 位")
    account.password_hash = hash_password(request.new_password)
    db.commit()
    return {"ok": True}

