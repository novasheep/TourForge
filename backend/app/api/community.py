"""旅行攻略社区：公开只读 + 登录用户发布/互动。"""
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app.core.auth import current_actor
from app.core.database import get_db
from app.models import CommunityComment, CommunityCommentLike, CommunityLike, CommunityPost, Favorite, Itinerary, ItineraryItem, UserAccount, Village
from app.services.llm_service import LlmService
from app.services.hot_score import hot_level, hot_score
from app.services.private_access import ensure_owned_session, owned_itinerary, public_items
from app.models import ChatSession

router = APIRouter(prefix="/community", tags=["community"])

VIEW_DEDUP_SECONDS = 30 * 60  # 同一浏览器 30 分钟内重复打开不重复计阅读

BOT_UA_MARKERS = ("bot", "spider", "crawl", "preview", "headless", "curl", "wget", "python-requests")


def is_bot_ua(user_agent: str) -> bool:
    ua = (user_agent or "").lower()
    return any(marker in ua for marker in BOT_UA_MARKERS)


def _cookie_seen_recently(value: str) -> bool:
    """读取阅读去重 cookie：值存最近一次计数的时间戳。"""
    if not value:
        return False
    try:
        last = int(value)
    except (TypeError, ValueError):
        return False
    return (datetime.now().timestamp() - last) < VIEW_DEDUP_SECONDS


def _published_source(db: Session, post: CommunityPost):
    """Legacy posts cannot publish a foreign itinerary through a guessed ID."""
    if not post.itinerary_id:
        return None
    source = db.get(Itinerary, post.itinerary_id)
    session = db.get(ChatSession, source.session_id) if source and source.session_id else None
    if (not source or source.status == "deleted" or not session or session.deleted_at
            or session.guest_id != f"user:{post.user_id}"):
        return None
    return source


@router.get("/posts/{post_id}/itinerary")
def get_published_itinerary(post_id: int, db: Session = Depends(get_db)):
    post = db.get(CommunityPost, post_id)
    if not post or post.status != "published":
        raise HTTPException(status_code=404, detail="post not found")
    source = _published_source(db, post)
    if not source:
        raise HTTPException(status_code=404, detail="published itinerary not found")
    items = public_items(source)
    return dict(id=source.id, village_id=source.village_id, title=post.title,
                status="published", total_cost=sum(i["estimated_cost"] for i in items),
                total_minutes=sum(i["duration_minutes"] for i in items), items=items)


def _author_name(db: Session, user_id: Optional[int], fallback: str = "") -> str:
    if user_id:
        user = db.get(UserAccount, user_id)
        if user:
            return user.name or user.username
    return fallback or "匿名旅行者"


def _post_out(post: CommunityPost, actor: Optional[dict] = None, db: Optional[Session] = None) -> dict:
    liked = False
    collected = False
    if actor and actor.get("user_id") and db is not None:
        liked = (
            db.query(CommunityLike)
            .filter(CommunityLike.post_id == post.id, CommunityLike.user_id == actor["user_id"])
            .first()
            is not None
        )
        collected = (
            db.query(Favorite)
            .filter(
                Favorite.guest_id == f"user:{actor['user_id']}",
                Favorite.target_type == "community_post",
                Favorite.target_id == post.id,
            )
            .first()
            is not None
        )
    # 帖子上没单独设封面时，回退到关联行程上的封面（「我的行程」里上传的那张）
    cover = post.cover_image_url or ""
    if not cover and post.itinerary_id and db is not None:
        source = db.get(Itinerary, post.itinerary_id)
        if source and isinstance(source.request_json, dict):
            cover = str(source.request_json.get("cover_image_url") or "")
    score = hot_score(
        post.view_count or 0, post.like_count, post.collect_count, post.comment_count,
        post.published_at or post.created_at,
    )
    return {
        "id": post.id,
        "user_id": post.user_id,
        "title": post.title,
        "excerpt": post.excerpt,
        "content": post.content,
        "cover_image_url": cover,
        "author_name": post.author_name,
        "knowledge_consent": bool(post.knowledge_consent),
        "destination": post.destination,
        "days": post.days,
        "itinerary_id": post.itinerary_id,
        "status": post.status,
        "like_count": post.like_count,
        "collect_count": post.collect_count,
        "comment_count": post.comment_count,
        "view_count": post.view_count or 0,
        "hot_score": score,
        "hot_level": hot_level(score),
        "published_at": post.published_at or post.created_at,
        "liked": liked,
        "collected": collected,
    }


@router.get("/posts")
def list_posts(
    keyword: str = "",
    destination: str = "",
    region: str = "",
    sort: str = "latest",
    db: Session = Depends(get_db),
    actor: dict = Depends(current_actor),
):
    """公开已发布攻略列表。支持按地区筛选与热度/日期排序（类似酒店筛选）。"""
    query = db.query(CommunityPost).filter(CommunityPost.status == "published")
    if keyword:
        like = f"%{keyword}%"
        query = query.filter(
            CommunityPost.title.ilike(like)
            | CommunityPost.excerpt.ilike(like)
            | CommunityPost.destination.ilike(like)
            | CommunityPost.author_name.ilike(like)
        )
    if destination:
        query = query.filter(CommunityPost.destination == destination)
    if region:
        # 地区模糊匹配：支持省份（安徽）或省市（黄山市）
        query = query.filter(CommunityPost.destination.ilike(f"%{region}%"))
    rows = query.limit(300).all()
    now = datetime.now()
    if sort == "hot":
        rows.sort(key=lambda p: hot_score(p.view_count or 0, p.like_count, p.collect_count, p.comment_count, p.published_at or p.created_at, now), reverse=True)
    elif sort == "likes":
        rows.sort(key=lambda p: p.like_count, reverse=True)
    elif sort == "collects":
        rows.sort(key=lambda p: p.collect_count, reverse=True)
    else:  # latest
        rows.sort(key=lambda p: (p.published_at or p.created_at, p.id), reverse=True)
    return [_post_out(p, actor, db) for p in rows[:100]]


@router.get("/region-counts")
def region_counts(db: Session = Depends(get_db)):
    """已发布攻略的地区计数：{"province"/"city"/"district": {名称: 数量}}。

    地区骨架由前端内置的全国省市区县数据提供，这里只负责按名称统计数量。
    """
    dests = [d or "" for (d,) in db.query(CommunityPost.destination).filter(CommunityPost.status == "published").all()]

    def count(*terms: str) -> int:
        picked = [t for t in terms if t]
        if not picked:
            return 0
        return sum(1 for d in dests if all(t in d for t in picked))

    # 用村落表得到规范的省/市/县名，作为计数键（未收录地区的数量自然为 0）
    villages = db.query(Village).all()
    provinces: dict[str, int] = {}
    cities: dict[str, int] = {}
    districts: dict[str, int] = {}
    for v in villages:
        if v.province:
            provinces[v.province] = count(v.province)
        if v.city and v.city != v.province:
            cities[v.city] = count(v.city)
        if v.district and v.district != v.city:
            districts[v.district] = count(v.district)
    return {"province": provinces, "city": cities, "district": districts}


@router.get("/posts/mine")
def list_my_posts(db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """当前用户发布/草稿的攻略（含已撤回），供「我的分享」管理页使用。

    必须声明在 /posts/{post_id} 之前，否则会被参数路由捕获。
    """
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    rows = (
        db.query(CommunityPost)
        .filter(CommunityPost.user_id == actor["user_id"], CommunityPost.status != "deleted")
        .order_by(CommunityPost.created_at.desc(), CommunityPost.id.desc())
        .all()
    )
    return [_post_out(p, actor, db) for p in rows]


@router.get("/posts/{post_id}")
def get_post(
    post_id: int,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    actor: dict = Depends(current_actor),
):
    post = db.get(CommunityPost, post_id)
    if not post or post.status != "published":
        raise HTTPException(status_code=404, detail="post not found")
    # 阅读数：同一浏览器 30 分钟内重复打开只计一次；作者本人打开不计
    viewer_id = (actor or {}).get("user_id")
    if post.user_id != viewer_id and not is_bot_ua(request.headers.get("user-agent", "")):
        cookie_key = f"read_{post_id}"
        last_read = request.cookies.get(cookie_key, "")
        if not _cookie_seen_recently(last_read):
            post.view_count = (post.view_count or 0) + 1
            db.commit()
            response.set_cookie(
                cookie_key,
                str(int(datetime.now().timestamp())),
                max_age=VIEW_DEDUP_SECONDS,
                httponly=True,
                samesite="lax",
            )
    return _post_out(post, actor, db)


@router.post("/posts")
def create_post(payload: dict, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    title = (payload.get("title") or "").strip()
    if not title:
        raise HTTPException(status_code=400, detail="请填写标题")
    status = payload.get("status") if payload.get("status") in {"draft", "published"} else "draft"
    if payload.get("itinerary_id") is not None:
        owned_itinerary(db, payload["itinerary_id"], actor)
    post = CommunityPost(
        user_id=actor["user_id"],
        knowledge_consent=payload.get("knowledge_consent") is True,
        author_name=_author_name(db, actor["user_id"], actor.get("name", "")),
        title=title[:160],
        excerpt=(payload.get("excerpt") or "")[:500],
        content=payload.get("content") or "",
        cover_image_url=payload.get("cover_image_url") or "",
        destination=(payload.get("destination") or "")[:120],
        days=max(1, int(payload.get("days") or 1)),
        itinerary_id=payload.get("itinerary_id"),
        status=status,
        published_at=datetime.now() if status == "published" else None,
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    return _post_out(post, actor, db)


@router.patch("/posts/{post_id}")
def update_post(post_id: int, payload: dict, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    post = db.get(CommunityPost, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="post not found")
    if post.user_id != actor.get("user_id") and "admin" not in (actor.get("roles") or []):
        raise HTTPException(status_code=403, detail="无权修改他人的攻略")
    if "knowledge_consent" in payload:
        if post.user_id != actor.get("user_id"):
            raise HTTPException(status_code=403, detail="仅作者可授权知识使用")
        post.knowledge_consent = payload["knowledge_consent"] is True
    for field in ("title", "excerpt", "content", "cover_image_url", "destination"):
        if field in payload and payload[field] is not None:
            value = str(payload[field])
            limits = {"title": 160, "excerpt": 500, "cover_image_url": 500, "destination": 120}
            setattr(post, field, value[:limits[field]] if field in limits else value)
    if "days" in payload and payload["days"]:
        post.days = max(1, int(payload["days"]))
    if "status" in payload and payload["status"] in {"draft", "published", "withdrawn"}:
        post.status = payload["status"]
        if post.status == "published" and not post.published_at:
            post.published_at = datetime.now()
    db.commit()
    db.refresh(post)
    return _post_out(post, actor, db)


@router.delete("/posts/{post_id}")
def delete_post(post_id: int, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    post = db.get(CommunityPost, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="post not found")
    if post.user_id != actor.get("user_id") and "admin" not in (actor.get("roles") or []):
        raise HTTPException(status_code=403, detail="无权删除他人的攻略")
    db.query(CommunityComment).filter(CommunityComment.post_id == post_id).delete(synchronize_session=False)
    db.query(CommunityLike).filter(CommunityLike.post_id == post_id).delete(synchronize_session=False)
    db.delete(post)
    db.commit()
    return {"deleted": post_id}


# —— 互动 ——
@router.post("/posts/{post_id}/like")
def toggle_like(post_id: int, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    post = db.get(CommunityPost, post_id)
    if not post or post.status != "published":
        raise HTTPException(status_code=404, detail="post not found")
    existing = (
        db.query(CommunityLike)
        .filter(CommunityLike.post_id == post_id, CommunityLike.user_id == actor["user_id"])
        .first()
    )
    if existing:
        db.delete(existing)
        post.like_count = max(0, post.like_count - 1)
        liked = False
    else:
        db.add(CommunityLike(post_id=post_id, user_id=actor["user_id"]))
        post.like_count += 1
        liked = True
    db.commit()
    return {"liked": liked, "like_count": post.like_count}


@router.post("/posts/{post_id}/collect")
def toggle_collect(post_id: int, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    post = db.get(CommunityPost, post_id)
    if not post or post.status != "published":
        raise HTTPException(status_code=404, detail="post not found")
    owner = f"user:{actor['user_id']}"
    existing = (
        db.query(Favorite)
        .filter(Favorite.guest_id == owner, Favorite.target_type == "community_post", Favorite.target_id == post_id)
        .first()
    )
    if existing:
        db.delete(existing)
        post.collect_count = max(0, post.collect_count - 1)
        collected = False
    else:
        db.add(Favorite(guest_id=owner, target_type="community_post", target_id=post_id, note=post.title))
        post.collect_count += 1
        collected = True
    db.commit()
    return {"collected": collected, "collect_count": post.collect_count}


def _comment_publisher(db: Session, comment: CommunityComment) -> tuple[str, str]:
    """评论者的头像与归属地（归属地存于用户画像 user_profile_json.region）。"""
    if not comment.user_id:
        return "", ""
    user = db.get(UserAccount, comment.user_id)
    if not user:
        return "", ""
    region = (user.user_profile_json or {}).get("region") or ""
    return user.avatar_url or "", str(region)


def _comment_out(comment: CommunityComment, user: Optional[UserAccount], liked: bool = False) -> dict:
    return {
        "id": comment.id,
        "user_id": comment.user_id,
        "parent_id": comment.parent_id,
        "reply_to_name": comment.reply_to_name or "",
        "author_name": comment.author_name,
        "avatar_url": (user.avatar_url if user else "") or "",
        "region": str(((user.user_profile_json or {}).get("region") if user else "") or ""),
        "content": comment.content,
        "like_count": comment.like_count or 0,
        "liked": liked,
        "created_at": comment.created_at,
    }


@router.get("/posts/{post_id}/comments")
def list_comments(post_id: int, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """评论列表：一级评论按「点赞数降序、时间新→旧」排序，回复挂在所属一级评论下按时间正序。"""
    rows = db.query(CommunityComment).filter(CommunityComment.post_id == post_id).all()
    user_ids = {c.user_id for c in rows if c.user_id}
    users = {u.id: u for u in db.query(UserAccount).filter(UserAccount.id.in_(user_ids or [0])).all()}
    my_id = actor.get("user_id") if actor else None
    liked_ids: set[int] = set()
    if my_id:
        liked_ids = {
            like.comment_id
            for like in db.query(CommunityCommentLike)
            .filter(CommunityCommentLike.user_id == my_id, CommunityCommentLike.comment_id.in_([c.id for c in rows] or [0]))
            .all()
        }

    def order_key(c: CommunityComment):
        return (-(c.like_count or 0), -(c.created_at or datetime(1970, 1, 1)).timestamp(), -c.id)

    roots = sorted([c for c in rows if not c.parent_id], key=order_key)
    replies: dict[int, list[CommunityComment]] = {}
    for c in rows:
        if c.parent_id:
            replies.setdefault(c.parent_id, []).append(c)

    out = []
    for root in roots:
        item = _comment_out(root, users.get(root.user_id), root.id in liked_ids)
        item["replies"] = [
            _comment_out(reply, users.get(reply.user_id), reply.id in liked_ids)
            for reply in sorted(replies.get(root.id, []), key=lambda x: ((x.created_at or datetime(1970, 1, 1)), x.id))
        ]
        out.append(item)
    # 父评论被删除的孤立回复也展示在末尾，避免内容丢失
    known = {root.id for root in roots}
    for parent_id, group in replies.items():
        if parent_id in known:
            continue
        out.extend(
            _comment_out(reply, users.get(reply.user_id), reply.id in liked_ids)
            for reply in sorted(group, key=lambda x: ((x.created_at or datetime(1970, 1, 1)), x.id))
        )
    return out


@router.post("/posts/{post_id}/comments")
def add_comment(post_id: int, payload: dict, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    post = db.get(CommunityPost, post_id)
    if not post or post.status != "published":
        raise HTTPException(status_code=404, detail="post not found")
    content = (payload.get("content") or "").strip()
    if not content:
        raise HTTPException(status_code=400, detail="评论不能为空")
    parent = None
    if payload.get("parent_id") is not None:
        parent = db.get(CommunityComment, int(payload["parent_id"]))
        if not parent or parent.post_id != post_id:
            raise HTTPException(status_code=404, detail="回复的评论不存在")
        # 回复统一挂到一级评论下，保持两层结构
        if parent.parent_id:
            parent = db.get(CommunityComment, parent.parent_id)
    comment = CommunityComment(
        post_id=post_id,
        user_id=actor["user_id"],
        parent_id=parent.id if parent else None,
        reply_to_name=(parent.author_name if parent else "")[:80],
        author_name=_author_name(db, actor["user_id"], actor.get("name", "")),
        content=content[:1000],
        # 评论时间不能早于发帖时间（历史数据修正后的兜底）
        created_at=max(datetime.now(), post.published_at) if post.published_at else None,
    )
    db.add(comment)
    post.comment_count += 1
    db.commit()
    db.refresh(comment)
    user = db.get(UserAccount, comment.user_id) if comment.user_id else None
    return _comment_out(comment, user)


@router.patch("/posts/{post_id}/comments/{comment_id}")
def update_comment(post_id: int, comment_id: int, payload: dict, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    comment = db.get(CommunityComment, comment_id)
    if not comment or comment.post_id != post_id:
        raise HTTPException(status_code=404, detail="comment not found")
    if comment.user_id != actor.get("user_id") and "admin" not in (actor.get("roles") or []):
        raise HTTPException(status_code=403, detail="只能修改自己的评论")
    content = (payload.get("content") or "").strip()
    if not content:
        raise HTTPException(status_code=400, detail="评论不能为空")
    comment.content = content[:1000]
    db.commit()
    db.refresh(comment)
    return {"id": comment.id, "user_id": comment.user_id, "author_name": comment.author_name, "content": comment.content, "created_at": comment.created_at}


@router.post("/posts/{post_id}/comments/{comment_id}/like")
def toggle_comment_like(post_id: int, comment_id: int, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """评论点赞 / 取消点赞，返回最新点赞数。"""
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    comment = db.get(CommunityComment, comment_id)
    if not comment or comment.post_id != post_id:
        raise HTTPException(status_code=404, detail="comment not found")
    existing = (
        db.query(CommunityCommentLike)
        .filter(CommunityCommentLike.comment_id == comment_id, CommunityCommentLike.user_id == actor["user_id"])
        .first()
    )
    if existing:
        db.delete(existing)
        comment.like_count = max(0, (comment.like_count or 0) - 1)
        liked = False
    else:
        db.add(CommunityCommentLike(comment_id=comment_id, user_id=actor["user_id"]))
        comment.like_count = (comment.like_count or 0) + 1
        liked = True
    db.commit()
    return {"liked": liked, "like_count": comment.like_count}


@router.delete("/posts/{post_id}/comments/{comment_id}")
def delete_comment(post_id: int, comment_id: int, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    comment = db.get(CommunityComment, comment_id)
    if not comment or comment.post_id != post_id:
        raise HTTPException(status_code=404, detail="comment not found")
    if comment.user_id != actor.get("user_id") and "admin" not in (actor.get("roles") or []):
        raise HTTPException(status_code=403, detail="只能删除自己的评论")
    post = db.get(CommunityPost, post_id)
    # 删除评论时一并清理其点赞与该评论下的回复，并校准帖子评论计数
    removed = 1
    if not comment.parent_id:
        child_ids = [c.id for c in db.query(CommunityComment).filter(CommunityComment.parent_id == comment.id).all()]
        if child_ids:
            db.query(CommunityCommentLike).filter(CommunityCommentLike.comment_id.in_(child_ids)).delete(synchronize_session=False)
            removed += db.query(CommunityComment).filter(CommunityComment.id.in_(child_ids)).delete(synchronize_session=False)
    db.query(CommunityCommentLike).filter(CommunityCommentLike.comment_id == comment.id).delete(synchronize_session=False)
    db.delete(comment)
    if post:
        post.comment_count = max(0, (post.comment_count or 0) - removed)
    db.commit()
    return {"deleted": comment_id}


@router.get("/comments/mine")
def list_my_comments(db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """当前用户发表的全部社区评论（附原帖标题/链接），供「我的评论」管理页使用。"""
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    rows = (
        db.query(CommunityComment)
        .filter(CommunityComment.user_id == actor["user_id"])
        .order_by(CommunityComment.created_at.desc())
        .limit(300)
        .all()
    )
    post_ids = {c.post_id for c in rows}
    posts = {p.id: p for p in db.query(CommunityPost).filter(CommunityPost.id.in_(post_ids or [0])).all()}
    return [
        {
            "id": c.id,
            "post_id": c.post_id,
            "post_title": (posts.get(c.post_id).title if posts.get(c.post_id) else ""),
            "content": c.content,
            "created_at": c.created_at,
        }
        for c in rows
    ]


@router.post("/comments/batch-delete")
def batch_delete_comments(payload: dict, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """批量删除自己的评论。payload: {"ids": [comment_id, ...]}"""
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    ids = [int(x) for x in (payload.get("ids") or [])]
    if not ids:
        return {"deleted": 0}
    comments = (
        db.query(CommunityComment)
        .filter(CommunityComment.user_id == actor["user_id"], CommunityComment.id.in_(ids))
        .all()
    )
    affected_posts: dict[int, int] = {}
    for c in comments:
        removed = 1
        if not c.parent_id:
            child_ids = [x.id for x in db.query(CommunityComment).filter(CommunityComment.parent_id == c.id).all()]
            if child_ids:
                db.query(CommunityCommentLike).filter(CommunityCommentLike.comment_id.in_(child_ids)).delete(synchronize_session=False)
                removed += db.query(CommunityComment).filter(CommunityComment.id.in_(child_ids)).delete(synchronize_session=False)
        db.query(CommunityCommentLike).filter(CommunityCommentLike.comment_id == c.id).delete(synchronize_session=False)
        affected_posts[c.post_id] = affected_posts.get(c.post_id, 0) + removed
        db.delete(c)
    for pid, n in affected_posts.items():
        post = db.get(CommunityPost, pid)
        if post:
            post.comment_count = max(0, post.comment_count - n)
    db.commit()
    return {"deleted": len(comments)}


@router.post("/posts/{post_id}/save")
def save_post_as_itinerary(post_id: int, db: Session = Depends(get_db), actor: dict = Depends(current_actor)):
    """把一条公开攻略另存为自己的行程副本。"""
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    post = db.get(CommunityPost, post_id)
    if not post or post.status != "published":
        raise HTTPException(status_code=404, detail="post not found")
    # 若攻略关联了结构化行程，复制其点位；否则用正文生成占位行程
    source = _published_source(db, post)
    session = ensure_owned_session(db, None, actor)
    itinerary = Itinerary(
        session_id=session.id,
        village_id=source.village_id if source else 0,
        title=f"{post.title}（副本）"[:160],
        status="draft",
        request_json={"source": "community", "post_id": post_id, "destination": post.destination},
    )
    db.add(itinerary)
    db.flush()
    if source:
        visible = {item["id"] for item in public_items(source)}
        for item in source.items:
            if item.id not in visible:
                continue
            db.add(
                ItineraryItem(
                    itinerary_id=itinerary.id,
                    resource_id=item.resource_id,
                    day=item.day,
                    order_no=item.order_no,
                    place_name=item.place_name,
                    longitude=item.longitude,
                    latitude=item.latitude,
                    arrival_time=item.arrival_time,
                    duration_minutes=item.duration_minutes,
                    estimated_cost=item.estimated_cost,
                    reason=item.reason,
                    meta_json=next(i["meta_json"] for i in public_items(source) if i["id"] == item.id),
                )
            )
        itinerary.total_cost = sum(i["estimated_cost"] for i in public_items(source))
        itinerary.total_minutes = sum(i["duration_minutes"] for i in public_items(source))
    db.commit()
    db.refresh(itinerary)
    return {"itinerary_id": itinerary.id}


# —— AI 辅助（需要登录）：生成标题 / 改写文案 ——
@router.post("/ai/title")
async def ai_title(payload: dict, actor: dict = Depends(current_actor)):
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    content = (payload.get("content") or "").strip()
    if not content:
        raise HTTPException(status_code=400, detail="请先填写正文")
    title = await LlmService().generate_post_title(content)
    if not title:
        raise HTTPException(status_code=502, detail="标题生成失败，请稍后重试")
    return {"title": title}


@router.post("/ai/rewrite")
async def ai_rewrite(payload: dict, actor: dict = Depends(current_actor)):
    if not actor.get("user_id"):
        raise HTTPException(status_code=401, detail="请先登录")
    content = (payload.get("content") or "").strip()
    if not content:
        raise HTTPException(status_code=400, detail="请先填写正文")
    text = await LlmService().rewrite_text(content, str(payload.get("instruction") or ""))
    if not text:
        raise HTTPException(status_code=502, detail="文案改写失败，请稍后重试")
    return {"content": text}
