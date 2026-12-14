"""用大模型为 5 个演示用户生成村落旅行攻略并发布到旅行社区，附带评论互动。

用法（在 backend 目录、city 环境）：
    python scripts/generate_community_guides.py            # 生成并发布
    python scripts/generate_community_guides.py --rebuild-post3   # 同时重写拾光旅人的宏村攻略

图片优先级：
  1. 广富林使用 E:\\桌面\\Desktop\\广富林 下的实拍素材（上传到 MinIO）
  2. 其他村落使用系统里已收录的村落封面 / 景点图片
"""
from __future__ import annotations

import argparse
import asyncio
import mimetypes
import random
import re
import sys
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.models import CommunityComment, CommunityCommentLike, CommunityLike, CommunityPost, Resource, UserAccount, Village  # noqa: E402
from app.services.llm_service import LlmService  # noqa: E402
from app.services.storage_service import StorageService  # noqa: E402

GUANGFULIN_DIR = Path(r"E:\桌面\Desktop\广富林")
PASSWORD_USERNAME = "triper_"  # 演示用户前缀

# 五组：用户 -> (村落ID, 一句话提示词)
ASSIGNMENTS: list[tuple[int, int, str]] = [
    (
        454, 6,
        "我们4个人，11月9日自驾从西安出发，去陕西礼泉袁家村玩2天，总预算1600元，喜欢关中小吃、作坊手作和慢节奏的乡村生活。",
    ),
    (
        476, 3,
        "我和朋友2个人，11月6日从杭州出发坐高铁去安徽宏村玩1天，人均600元，偏爱摄影、非遗木雕和徽派建筑。",
    ),
    (
        519, 11,
        "我们3个人，11月下旬自驾从芜湖到安徽绩溪蜀马村玩1天，总预算900元，喜欢安静的古村、水碓和乡村徒步。",
    ),
    (
        550, 22,
        "我和闺蜜2个人，11月8日从上海徐汇出发去松江广富林文化遗址玩1天，总预算500元，喜欢人文历史与古风摄影。",
    ),
    (
        535, 20,
        "我们一家三口，11月中旬从北京出发去河北蔚县西古堡村玩2天，总预算2500元，喜欢古堡建筑、暖泉打树花民俗和慢游。",
    ),
]

# 广富林配图：关键词 -> 桌面素材相对路径（可多张，取前 2 张）
GUANGFULIN_IMAGES: dict[str, list[str]] = {
    "展示馆": ["1280X1280222.PNG", "download_image (1).webp"],
    "水下": ["1280X1280222.PNG", "download_image (1).webp"],
    "知也": ["download_image.webp", "广富林.PNG"],
    "禅寺": ["download_image.webp", "广富林.PNG"],
    "朵云": ["1280X1280 (1).PNG", "1280X1280.PNG"],
    "书院": ["1280X1280 (1).PNG", "1280X1280.PNG"],
    "骨针": ["1280X1280 (2).PNG", "广富林 封面.PNG"],
    "一尺花园": [r"推荐餐饮\园内餐饮​：一尺花园（老宅咖啡馆.png", r"推荐餐饮\园内餐饮​：一尺花园（老宅咖啡馆2.png"],
    "咖啡": [r"推荐餐饮\园内餐饮​：一尺花园（老宅咖啡馆.png", r"推荐餐饮\园内餐饮​：一尺花园（老宅咖啡馆2.png"],
    "希尔顿": [r"推荐住宿\广富林希尔顿酒店.PNG", r"推荐住宿\酒店.PNG"],
    "酒店": [r"推荐住宿\广富林希尔顿酒店.PNG", r"推荐住宿\酒店.PNG"],
}
GUANGFULIN_COVER = "1280X1280222.PNG"

POST_COMMENTS = [
    "写得太细致了，正准备照着这个走一趟。",
    "照片拍得真好看，请问是什么相机？",
    "这个预算好实在，比我想的便宜。",
    "请问周末去人多吗，需要提前预约吗？",
    "路线安排得刚刚好，不赶也不闲。",
    "被你种草了，已经加入收藏。",
    "带孩子去合适吗？想让他也看看老手艺。",
    "感谢分享，省了我一晚上的功课。",
    "这个时节去是不是正好？怕太冷。",
    "吃饭可以推荐一下具体的店吗？",
    "已经按你的路线去过了，体验很好，回来补个赞。",
    "楼主文字很有画面感，读完像自己走了一遍。",
    "交通部分写得很清楚，对不开车的人太友好了。",
    "请问附近停车方便吗？",
    "这个村子人也太少了，宝藏目的地。",
    "收藏了，等请年假就去。",
    "很真实的分享，没有那种打卡流水账的感觉。",
    "想问问住宿有什么推荐？",
    "拍照机位那几条很实用，记下来了。",
    "看完立刻把行程抄了，谢谢博主。",
]

REPLIES = [
    "同问，蹲一个回复。",
    "我去过，确实值得。",
    "谢谢提醒，正好用得上。",
    "哈哈，我也打算周末去。",
    "这条路线我也走过，确实舒服。",
    "被你说得也心动了。",
    "可以，那边交通不算难。",
    "已收藏，感谢。",
]


def _corner_keywords(name: str) -> list[str]:
    return [k for k in GUANGFULIN_IMAGES if k in name]


def upload_guangfulin_images() -> dict[str, list[str]]:
    """上传桌面上的广富林素材到 MinIO，返回 关键词 -> [url] 映射。"""
    storage = StorageService()
    if storage.active_backend() != "minio":
        raise RuntimeError("对象存储不可用，请先启动 MinIO")

    cache: dict[str, str] = {}
    out: dict[str, list[str]] = {}
    for keyword, files in GUANGFULIN_IMAGES.items():
        urls: list[str] = []
        for rel in files:
            path = GUANGFULIN_DIR / rel
            if not path.exists():
                continue
            if rel in cache:
                urls.append(cache[rel])
                continue
            content_type = mimetypes.guess_type(path.name)[0] or "image/jpeg"
            url = storage.upload(path.read_bytes(), path.name, content_type, prefix="guides/guangfulin")
            if url:
                cache[rel] = url
                urls.append(url)
        out[keyword] = list(dict.fromkeys(urls))
    return out


def village_image_pool(db, village: Village) -> tuple[list[str], dict[str, list[str]]]:
    """返回 (村落封面候选, 景点名 -> 图片列表)。"""
    covers: list[str] = []
    if village.cover_image_url:
        covers.append(village.cover_image_url)
    for img in village.images or []:
        if img:
            covers.append(img)
    by_point: dict[str, list[str]] = {}
    for res in db.query(Resource).filter(Resource.village_id == village.id).all():
        imgs = [u for u in (res.images or []) if u]
        if res.cover_image_url:
            imgs.insert(0, res.cover_image_url)
        if imgs:
            by_point[res.name] = imgs
        covers.extend(imgs)
    return list(dict.fromkeys(covers)), by_point


def build_system_prompt(position: str, village: Village) -> str:
    return (
        "你是资深乡村旅行博主，擅长写有温度、有细节、可信的中文旅行攻略（Markdown）。"
        "写作要求：第一人称；不写夸张营销语；具体到时间、路线、花费；语气自然，像朋友分享。"
        f"你这次的出行身份：{position}。目的地是{village.province}{village.city}{village.district}{village.name}。"
    )


def build_user_prompt(prompt_sentence: str, village: Village, points: list[str], image_keys: list[str], has_guangfulin_style: bool) -> str:
    point_line = "、".join(points[:10]) if points else "村落内的主要点位"
    img_line = "、".join(image_keys) if image_keys else ""
    extra = ""
    if has_guangfulin_style:
        extra = (
            "广富林部分是全文重点，要写得最细致、最有画面感（水下博物馆、知也禅寺、朵云书院、骨针广场、一尺花园、希尔顿酒店等），"
            "每个点位 150 字以上，写出光线、材质、声音、拍照时机。"
        )
    img_rule = (
        "在对应小节正文之后，单独一行写一个图片占位符 [[IMG:点位名]]，点位名从下面列表里选：" + img_line + "。"
        "每个点位最多一个占位符，不要编造图片地址。"
        if img_line else "不要插入任何图片占位符或图片链接。"
    )
    return (
        f"出行需求：{prompt_sentence}\n\n"
        f"可写的点位：{point_line}。\n\n"
        "只输出正文 Markdown（不要一级标题、不要代码块、不要 JSON）。结构固定为：\n"
        "1) 一段开头引言（150 字左右，交代人数/天数/预算/出发地/时间/偏好）\n"
        "2) 「## 行程安排」一张表格（时间 / 安排 / 花费），末尾一行写合计\n"
        "3) 「## 必去点位」3-5 个小节，每节 ### 点位名 + 正文"
        + ("；" + extra if extra else "") + "\n"
        "4) 「## 出行与花费小结」（交通方式、总花费拆解、省钱提示）\n"
        "5) 「## 实用提示」（预约、天气、穿着、拍照注意）\n"
        f"{img_rule}\n"
        "全文 900-1500 字。"
    )


def replace_placeholders(content: str, village: Village, guangfulin_map: dict[str, list[str]], point_images: dict[str, list[str]], fallback: list[str], rng: random.Random) -> str:
    """把 [[IMG:点位名]] 替换成真实图片链接；无法匹配时用该村落已有图片。"""
    def pick(name: str) -> list[str]:
        if guangfulin_map:
            for kw in _corner_keywords(name):
                if guangfulin_map.get(kw):
                    return guangfulin_map[kw][:2]
        for res_name, imgs in point_images.items():
            if res_name and (res_name in name or name in res_name):
                return imgs[:2]
        return fallback[:2] if fallback else []

    used_fallback: set[int] = set()

    def resolve(match: re.Match) -> str:
        name = match.group(1).strip()
        urls = pick(name)
        if not urls and fallback:
            # 轮换使用村落图片，避免同一张重复出现
            start = len(used_fallback) % len(fallback)
            urls = [fallback[start]]
            used_fallback.add(start)
        if not urls:
            return ""
        return "\n".join(f"![{name}]({url})" for url in urls)

    return re.sub(r"\[\[IMG:([^\]]+)\]\]", resolve, content)


async def generate_markdown(llm: LlmService, system: str, user: str) -> str:
    last_err = ""
    for attempt, (tokens, timeout) in enumerate([(4000, 180), (7000, 300), (7000, 300)], start=1):
        try:
            text = await llm._deepseek_chat(system, user, max_tokens=tokens, timeout_seconds=timeout)
        except Exception as exc:  # 网络抖动重试
            last_err = f"{type(exc).__name__}: {exc}"
            await asyncio.sleep(2 * attempt)
            continue
        if text and text.strip():
            text = text.strip()
            if text.startswith("```"):
                text = re.sub(r"^```[a-zA-Z]*\n?", "", text)
                text = re.sub(r"\n?```$", "", text).strip()
            # 完整性校验：被截断的正文（缺小节或过短）不采用，继续重试
            if is_complete_guide(text):
                return text
            last_err = f"incomplete content ({len(text)} chars)"
            await asyncio.sleep(2 * attempt)
            continue
        last_err = "empty content"
        await asyncio.sleep(2 * attempt)
    raise RuntimeError(f"大模型多次返回为空/失败：{last_err}")


def is_complete_guide(text: str) -> bool:
    """攻略完整性：包含行程安排与必去点位小节，且正文长度足够（防止推理模型输出被截断）。"""
    return (
        len(text) >= 1200
        and ("## 行程安排" in text or "## 行程" in text)
        and ("## 必去" in text or "## 必打卡" in text or "## 游玩" in text)
    )


def excerpt_of(content: str, limit: int = 110) -> str:
    plain = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", content)
    plain = re.sub(r"[#>*`|\-\n]", " ", plain)
    plain = re.sub(r"\s+", " ", plain).strip()
    return plain[:limit]


def seed_comments_for_post(db, post: CommunityPost, users: list[UserAccount], rng: random.Random, count: int | None = None) -> None:
    """给帖子生成 10-20 条评论（部分带点赞和回复），评论时间不早于发帖时间。"""
    now = datetime.now()
    target = count or rng.randint(10, 20)
    pool = POST_COMMENTS[:]
    rng.shuffle(pool)
    published = post.published_at or post.created_at or now
    span = max(1.0, (now - published).total_seconds())
    commenters = [u for u in users if u.id != post.user_id]
    created: list[CommunityComment] = []
    for i in range(target):
        author = commenters[i % len(commenters)]
        when = published + timedelta(seconds=rng.uniform(0.02, 0.95) * span)
        when = min(when, now - timedelta(seconds=30))
        like_target = rng.randint(2, 25) if i < 4 else rng.choice([0, 1, 2, 3, 5, 8, 12])
        comment = CommunityComment(
            post_id=post.id,
            user_id=author.id,
            author_name=author.name or author.username,
            content=(pool[i] if i < len(pool) else rng.choice(POST_COMMENTS)),
            like_count=0,
            created_at=when,
        )
        db.add(comment)
        db.flush()
        created.append(comment)
        # 评论点赞
        for liker in rng.sample(commenters, min(like_target, len(commenters))):
            db.add(CommunityCommentLike(comment_id=comment.id, user_id=liker.id))
            comment.like_count += 1
    # 部分评论有回复
    for parent in rng.sample(created, min(len(created), rng.randint(3, 6))):
        for _ in range(rng.randint(1, 2)):
            replier = rng.choice(commenters)
            if replier.id == parent.user_id:
                continue
            when = (parent.created_at or published) + timedelta(minutes=rng.randint(5, 180))
            when = min(when, now - timedelta(seconds=10))
            db.add(CommunityComment(
                post_id=post.id,
                user_id=replier.id,
                parent_id=parent.id,
                reply_to_name=parent.author_name,
                author_name=replier.name or replier.username,
                content=rng.choice(REPLIES),
                created_at=when,
            ))
            db.flush()
    post.comment_count = db.query(CommunityComment).filter(CommunityComment.post_id == post.id).count()
    db.commit()


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--rebuild-post3", action="store_true", help="同时重写拾光旅人的「宏村两日非遗之旅」")
    args = parser.parse_args()

    rng = random.Random(20261024)
    db = SessionLocal()
    llm = LlmService()
    try:
        print("上传广富林图片…")
        guangfulin_map = upload_guangfulin_images()
        guangfulin_cover = guangfulin_map.get("展示馆", [""])[0]
        print("  已上传:", sum(len(v) for v in guangfulin_map.values()), "张")

        demo_users = db.query(UserAccount).filter(UserAccount.username.like(f"{PASSWORD_USERNAME}%")).all()
        if len(demo_users) < 20:
            raise RuntimeError("演示用户不足，请先运行 seed_demo_users.py")

        for user_id, village_id, prompt in ASSIGNMENTS:
            user = db.get(UserAccount, user_id)
            village = db.get(Village, village_id)
            if not user or not village:
                print("跳过：用户或村落不存在", user_id, village_id)
                continue
            existing = (
                db.query(CommunityPost)
                .filter(CommunityPost.user_id == user_id, CommunityPost.destination.like(f"%{village.name}%"), CommunityPost.status == "published")
                .first()
            )
            if existing:
                print(f"跳过（已存在）：{user.name} → {village.name}")
                continue

            covers, point_images = village_image_pool(db, village)
            points = list(point_images.keys())
            if village.id == 22:
                points = ["广富林文化展示馆", "广富林文化遗址-知也禅寺", "朵云书院(广富林店)", "骨针广场", "一尺花园咖啡馆", "广富林希尔顿酒店"]
                image_keys = ["展示馆", "知也禅寺", "朵云书院", "骨针广场", "一尺花园", "希尔顿酒店"]
                covers = [url for urls in guangfulin_map.values() for url in urls]
            else:
                image_keys = points[:6]

            print(f"生成攻略：{user.name} → {village.name}")
            content = await generate_markdown(
                llm,
                build_system_prompt(f"{user.name}", village),
                build_user_prompt(prompt, village, points, image_keys, village.id == 22),
            )
            content = replace_placeholders(content, village, guangfulin_map if village.id == 22 else {}, point_images, covers, rng)

            cover = guangfulin_cover if village.id == 22 else (village.cover_image_url or (covers[0] if covers else ""))
            published = datetime.now() - timedelta(days=rng.randint(1, 3), hours=rng.randint(0, 8))
            title = f"{village.name} · {user.name}的旅行记录"
            post = CommunityPost(
                user_id=user.id,
                knowledge_consent=False,
                author_name=user.name or user.username,
                title=title[:160],
                excerpt=excerpt_of(content),
                content=content,
                cover_image_url=cover,
                destination=f"{village.province}{village.city}{village.district}"[:120],
                days=2 if "2天" in prompt or "两日" in prompt else 1,
                itinerary_id=None,
                status="published",
                published_at=published,
                created_at=published,
            )
            db.add(post)
            db.commit()
            db.refresh(post)
            seed_comments_for_post(db, post, demo_users, rng)
            print(f"  已发布 #{post.id}：{title}（评论 {post.comment_count} 条）")

        if args.rebuild_post3:
            print("重写拾光旅人的「宏村两日非遗之旅」…")
            post = db.get(CommunityPost, 3)
            village = db.get(Village, 3)
            covers, point_images = village_image_pool(db, village)
            prompt = "我们两个人，11月16日从南京坐高铁出发去安徽宏村玩2天，总预算1200元，喜欢非遗木雕、徽派建筑和慢节奏摄影。"
            content = await generate_markdown(
                llm,
                build_system_prompt("拾光旅人", village),
                build_user_prompt(prompt, village, list(point_images.keys()), list(point_images.keys())[:6], False),
            )
            content = replace_placeholders(content, village, {}, point_images, covers, rng)
            post.content = content
            post.excerpt = excerpt_of(content)
            post.cover_image_url = village.cover_image_url or (covers[0] if covers else post.cover_image_url)
            post.days = 2
            db.commit()
            print("  已更新 #3，正文", len(content), "字")

        print("完成。")
    finally:
        db.close()


if __name__ == "__main__":
    asyncio.run(main())
