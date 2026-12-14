"""批量创建演示用普通用户，并生成村落/景点的收藏、点赞与社区攻略评论。

用法（在 backend 目录、city 环境）：
    python scripts/seed_demo_users.py            # 创建用户 + 生成互动
    python scripts/seed_demo_users.py --reset    # 先清掉本脚本创建的用户及其互动再重建

脚本可重复执行：已存在的用户名会跳过，互动按 (用户, 目标) 去重。
"""
from __future__ import annotations

import argparse
import random
import sys
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.models import (  # noqa: E402
    CommunityComment,
    CommunityCommentLike,
    CommunityLike,
    CommunityPost,
    Favorite,
    Resource,
    Role,
    UserAccount,
    UserRole,
    Village,
)

PASSWORD = "city@2026"
USERNAME_PREFIX = "triper_"
SEED = 20261024
AVATAR_DIR = "avatars"  # 前端 public/avatars 下的预置头像

# 演示用户在社区里展示的归属地（评论头部「昵称 · 地区 · 时间」）
REGIONS = [
    "江苏", "浙江", "上海", "安徽", "湖北", "江西", "福建", "广东", "四川",
    "贵州", "湖南", "河南", "北京", "天津", "重庆", "云南", "广西", "山东",
]

# (昵称, 用户名) —— 昵称贴近真实中文社交账号风格
USERS: list[tuple[str, str]] = [
    ("阿沅的周末", "triper_ayuanyuan"),
    ("山川慢慢走", "triper_shanchuan"),
    ("小北在旅行", "triper_xiaobei"),
    ("江南烟雨客", "triper_jiangnan"),
    ("一只橘子酱", "triper_orange"),
    ("林间有风", "triper_linfeng"),
    ("背包客小七", "triper_xiaoqi"),
    ("听雨看山", "triper_tingyu"),
    ("半夏微凉", "triper_banxia"),
    ("竹林深处", "triper_zhulin"),
    ("晚风里的猫", "triper_windcat"),
    ("糖糖爱拍照", "triper_tangtang"),
    ("田野观察员", "triper_fieldwork"),
    ("慢半拍先生", "triper_slowpapa"),
    ("风吹麦浪", "triper_wheat"),
    ("云边有个小卖部", "triper_yunbian"),
    ("行走的相机", "triper_camera"),
    ("甜筒不加冰", "triper_icecream"),
    ("木鱼与山", "triper_muyu"),
    ("拾贝人", "triper_shell"),
    ("小鹿乱撞", "triper_deer"),
    ("南方有乔木", "triper_qiaomu"),
    ("稻草人不见", "triper_scarecrow"),
    ("十八岁出门远行", "triper_18travel"),
    ("屋顶上的猫", "triper_roofcat"),
    ("老张退休后", "triper_laozhang"),
    ("溪水长流", "triper_stream"),
    ("青石板路", "triper_bluestone"),
    ("一碗米线", "triper_noodle"),
    ("星星点灯", "triper_stars"),
    ("偏爱古镇", "triper_oldtown"),
    ("山野食堂", "triper_mountaintea"),
    ("小满", "triper_xiaoman"),
    ("远方的客人", "triper_guest"),
    ("摄影师阿凯", "triper_kai"),
    ("热爱生活的小吴", "triper_xiaowu"),
    ("梅子黄时雨", "triper_meizi"),
    ("白衬衫旅行者", "triper_white"),
    ("海边长大的孩子", "triper_seachild"),
    ("雾里看花", "triper_fog"),
    ("古村寻宝人", "triper_finder"),
    ("周末去哪儿", "triper_weekend"),
    ("柠檬酸了", "triper_lemon"),
    ("追光的旅人", "triper_lightchaser"),
    ("三叶草", "triper_clover"),
    ("山风与海", "triper_seawind"),
    ("老街旧梦", "triper_olddream"),
    ("芦苇微微", "triper_reed"),
    ("一碗甜酒酿", "triper_wine"),
    ("带娃看世界", "triper_family"),
    ("林下风致", "triper_linxia"),
    ("只想放空", "triper_empty"),
    ("青山见我", "triper_greenhill"),
    ("小雨伞", "triper_umbrella"),
    ("橘子汽水", "triper_soda"),
    ("走读乡村", "triper_readvillage"),
    ("风吹过的夏天", "triper_summer"),
    ("阿禾", "triper_ahe"),
    ("漫步者阿明", "triper_ming"),
    ("夏夜萤火", "triper_firefly"),
    ("稻田守望者", "triper_ricefield"),
    ("手作爱好者", "triper_handmade"),
    ("慢慢生活", "triper_slowlife"),
    ("背包里的猫", "triper_bagcat"),
    ("竹影清风", "triper_bamboo"),
    ("云上人家", "triper_cloudhome"),
    ("西窗烛", "triper_candle"),
    ("山茶花开", "triper_camellia"),
    ("一蓑烟雨", "triper_raincloak"),
    ("桃子的旅行日记", "triper_peach"),
    ("小院时光", "triper_courtyard"),
    ("晨雾中的村庄", "triper_morningfog"),
    ("苏苏爱生活", "triper_susu"),
    ("老巷子门口", "triper_alley"),
    ("食在旅途", "triper_gourmet"),
    ("看云的人", "triper_cloudwatch"),
    ("单车少年", "triper_bike"),
    ("春江水暖", "triper_springriver"),
    ("海盐芝士", "triper_cheese"),
    ("叶落知秋", "triper_autumn"),
    ("旅行中的小陈", "triper_chen"),
    ("西递西递", "triper_xidi"),
    ("水墨江南", "triper_ink"),
    ("小舟从此去", "triper_boat"),
    ("采蘑菇的姑娘", "triper_mushroom"),
    ("半山腰", "triper_hillside"),
    ("念旧的人", "triper_nostalgia"),
    ("拾荒少年", "triper_recycle"),
    ("风吹稻田", "triper_paddy"),
    ("山间清泉", "triper_spring"),
    ("爱看日落", "triper_sunset"),
    ("安静的美男子", "triper_quiet"),
    ("小城的午后", "triper_afternoon"),
    ("一杯白茶", "triper_whitetea"),
    ("绕村走一圈", "triper_walkaround"),
    ("老槐树下", "triper_locust"),
    ("夜航船", "triper_nightship"),
    ("青苔与石阶", "triper_moss"),
    ("刚好遇见你", "triper_meet"),
    ("邻家阿伯", "triper_neighbor"),
]

VILLAGE_FAVORITE_NOTES = [
    "想去这里住两天", "收藏给爸妈做参考", "照片太美了，先收藏", "今年秋天安排上",
    "适合拍照打卡", "适合带孩子去", "想周末放松一下", "古村氛围很浓郁",
    "看评价不错", "在地美食看起来很棒", "朋友推荐的地方", "计划明年春天去",
]

RESOURCE_FAVORITE_NOTES = [
    "想去体验一下", "正好在行程范围里", "看起来值得专程去", "手作体验应该很有趣",
    "适合下午去逛逛", "门票不贵，收藏", "听说这里的老师傅很厉害", "想带朋友一起去",
]

GENERIC_COMMENTS = [
    "写得好用心，照着走了一趟，基本没踩坑，感谢分享！",
    "图文都很清晰，收藏了，下个月准备去。",
    "这篇比攻略网站上的详细多了，路线安排很合理。",
    "按你推荐的时间点去，人确实少很多，体验很好。",
    "看完直接照着你的路线走，省了不少做攻略的时间。",
    "这是我看过写宏村最走心的一篇了，尤其是拍照建议。",
    "预算部分很有参考价值，我们一家三口差不多也是这个数。",
    "请问非周末去的话人流怎么样？想避开高峰。",
    "去年去过一次，看了你的攻略又想再去了。",
    "细节写得真好，连停车和小路都提到了。",
    "你这组照片调色太舒服了，是什么时候拍的？",
    "已经分享给朋友了，我们准备组队去一趟。",
    "第二站那段讲得好，之前去完全错过了。",
    "感谢整理，第一次去乡村旅行就靠你了。",
    "写得真实又克制，没有那种夸大的感觉，喜欢。",
    "吃饭那家店我也去过，确实值得推荐。",
    "想知道住的地方怎么选，有没有推荐的民宿？",
    "整体节奏安排得很好，不会太赶也不会太闲。",
    "被你种草了，已加入我的收藏夹。",
    "路线很清楚，导航地址也很准确，赞一个。",
    "文字有温度，读完像自己也走了一趟。",
    "抄作业成功！全程按你这个走，家里人都很满意。",
    "很实用的分享，尤其是三雕体验那一段。",
    "月沼清晨那几张照片太出片了，学起来了。",
    "谢谢博主，正好周末不知道去哪。",
    "看完就想收拾行李出发了，收藏收藏。",
    "这路线对不开车的朋友友好吗？想坐高铁过去。",
    "预算写得太实在了，比那些只晒图的强多了。",
    "古朴的村子配上你的文字，一下子就有画面感了。",
    "我上周刚去，跟你写的几乎一模一样，很靠谱。",
    "这个村落人少景美，感谢博主把这个宝藏地方分享出来。",
    "第三站的照片让我决定把它列进下个月的行程。",
    "写得像一个朋友在旁边给你讲，很舒服。",
    "请问单日往返来得及吗，还是在村里住一晚比较好？",
    "路书太细致了，连几点光线最好都标了。",
    "带孩子去合适吗？想让他也体验一下非遗。",
    "照着你的清单去吃了，没有一家踩雷。",
    "被你那句『慢慢读懂』打动了，这才是旅行的样子。",
    "已经订好票了，按你的路线走一遍。",
    "村口那家小店的茶我也喝过，味道很记挂。",
    "写得太细致了，第一次自助乡村游也不慌。",
    "这条路线很适合新手，强度刚刚好。",
    "刷到这篇是缘分，下个月就去。",
    "我妈妈看了也说想去，准备全家出动。",
    "收藏了，等休假必须安排。",
    "文笔真好，读完感觉自己也在石板路上走了一趟。",
    "在地体验那段讲得很动人，比单纯打卡有意义多了。",
    "想问下旺季人会不会很多，需不需要提前订。",
    "整体的节奏很舒服，不是那种赶场子的行程。",
    "能看出是真的去过，很多细节编不出来。",
    "推荐给同事了，他下周就去。",
    "照片和文字都很有呼吸感，喜欢这种分享。",
    "已经去过两次，看了你的攻略发现还漏了些地方，第三次走起。",
    "谢谢博主，帮我省了半天查资料的时间。",
    "原来还有这样的小路，上次完全没发现。",
    "这趟旅行感觉性价比很高，收藏备用。",
    "看你的路线安排我直接把行程抄了，太实用。",
    "写得认真的人值得一个赞，加油！",
]


def _ensure_role(db, user_id: int) -> None:
    role = db.query(Role).filter(Role.code == "user", Role.status == "active").first()
    if not role:
        return
    exists = db.query(UserRole).filter(UserRole.user_id == user_id, UserRole.role_id == role.id).first()
    if exists:
        exists.status = "active"
    else:
        db.add(UserRole(user_id=user_id, role_id=role.id, status="active"))


def create_users(db) -> list[UserAccount]:
    password_hash = hash_password(PASSWORD)
    created: list[UserAccount] = []
    for index, (name, username) in enumerate(USERS):
        avatar = f"/{AVATAR_DIR}/a{index % 12 + 1}.svg"
        region = REGIONS[index % len(REGIONS)]
        user = db.query(UserAccount).filter(UserAccount.username == username).first()
        if user:
            # 已存在的演示用户补齐头像与归属地，保持脚本可重复执行
            if not user.avatar_url:
                user.avatar_url = avatar
            user.user_profile_json = {**(user.user_profile_json or {}), "region": region}
            continue
        user = UserAccount(
            username=username,
            password_hash=password_hash,
            role="user",
            name=name,
            avatar_url=avatar,
            status="active",
            user_profile_json={"region": region},
        )
        db.add(user)
        db.flush()
        _ensure_role(db, user.id)
        created.append(user)
    db.commit()
    if created:
        print(f"新增用户 {len(created)} 个（密码统一 {PASSWORD}）")
    else:
        print("用户已存在，无需新增")
    return created


def reset_seed_data(db) -> None:
    users = db.query(UserAccount).filter(UserAccount.username.like(f"{USERNAME_PREFIX}%")).all()
    uids = [u.id for u in users]
    if not uids:
        return
    # 先删评论点赞，再删评论（回复、一级评论一起清），避免外键残留
    comment_ids = [c.id for c in db.query(CommunityComment).filter(CommunityComment.user_id.in_(uids)).all()]
    if comment_ids:
        db.query(CommunityCommentLike).filter(CommunityCommentLike.comment_id.in_(comment_ids)).delete(synchronize_session=False)
    db.query(CommunityComment).filter(CommunityComment.user_id.in_(uids)).delete(synchronize_session=False)
    db.query(CommunityLike).filter(CommunityLike.user_id.in_(uids)).delete(synchronize_session=False)
    db.query(CommunityCommentLike).filter(CommunityCommentLike.user_id.in_(uids)).delete(synchronize_session=False)
    db.query(Favorite).filter(Favorite.guest_id.in_([f"user:{i}" for i in uids])).delete(synchronize_session=False)
    db.query(UserRole).filter(UserRole.user_id.in_(uids)).delete(synchronize_session=False)
    db.query(UserAccount).filter(UserAccount.id.in_(uids)).delete(synchronize_session=False)
    db.commit()
    print(f"已清理 {len(uids)} 个演示用户及其互动")


def build_comment_pool(post_title: str, rng: random.Random) -> list[str]:
    """每篇攻略一份打乱的评论池：贴题的两条 + 通用评价，保证同篇下不重样。"""
    titled = [
        f"刚看完《{post_title}》这篇，信息很全，打算照着走一遍。",
        f"按《{post_title}》的路线走完了，全程很顺畅，非常感谢。",
        f"收藏了《{post_title}》，等假期就出发。",
        f"《{post_title}》写得太细了，连预算都标得清清楚楚。",
    ]
    pool = titled + GENERIC_COMMENTS[:]
    rng.shuffle(pool)
    return pool


def seed_interactions(db, rng: random.Random) -> None:
    users = db.query(UserAccount).filter(UserAccount.username.like(f"{USERNAME_PREFIX}%")).all()
    if not users:
        print("没有演示用户，跳过互动生成")
        return
    villages = db.query(Village).all()
    resources = db.query(Resource).all()
    posts = db.query(CommunityPost).filter(CommunityPost.status == "published").all()
    now = datetime.now()

    existing_village = {(f.guest_id, f.target_type, f.target_id) for f in db.query(Favorite).all()}
    existing_likes = {(like.post_id, like.user_id) for like in db.query(CommunityLike).all()}
    existing_comments = {(c.post_id, c.user_id) for c in db.query(CommunityComment).all()}
    comment_pools = {post.id: build_comment_pool(post.title, rng) for post in posts}

    fav_count = like_count = comment_count = 0

    for user in users:
        owner = f"user:{user.id}"
        # 第一次生成（该用户还没有任何收藏）才给基础互动量，
        # 重复执行只补缺失的项，避免每次重跑把数字翻倍
        first_round = not any(k[0] == owner for k in existing_village)
        # 每人收藏 2-4 个村落
        for village in rng.sample(villages, min(rng.randint(2, 4) if first_round else 0, len(villages))):
            key = (owner, "village", village.id)
            if key in existing_village:
                continue
            db.add(Favorite(
                guest_id=owner,
                target_type="village",
                target_id=village.id,
                note=rng.choice(VILLAGE_FAVORITE_NOTES),
                created_at=now - timedelta(days=rng.randint(1, 120), hours=rng.randint(0, 23)),
            ))
            existing_village.add(key)
            fav_count += 1

        # 每人收藏 2-5 个景点/资源
        for resource in rng.sample(resources, min(rng.randint(2, 5) if first_round else 0, len(resources))):
            key = (owner, "resource", resource.id)
            if key in existing_village:
                continue
            db.add(Favorite(
                guest_id=owner,
                target_type="resource",
                target_id=resource.id,
                note=rng.choice(RESOURCE_FAVORITE_NOTES),
                created_at=now - timedelta(days=rng.randint(1, 120), hours=rng.randint(0, 23)),
            ))
            existing_village.add(key)
            fav_count += 1

        # 给公开攻略点赞 1-3 篇
        for post in rng.sample(posts, min(rng.randint(1, 3) if first_round else 0, len(posts))):
            key = (post.id, user.id)
            if key in existing_likes:
                continue
            db.add(CommunityLike(
                post_id=post.id,
                user_id=user.id,
                created_at=now - timedelta(days=rng.randint(1, 90), hours=rng.randint(0, 23)),
            ))
            post.like_count = (post.like_count or 0) + 1
            existing_likes.add(key)
            like_count += 1

        # 给公开攻略收藏 0-1 篇
        for post in rng.sample(posts, min(rng.randint(0, 1) if first_round else 0, len(posts))):
            key = (owner, "community_post", post.id)
            if key in existing_village:
                continue
            db.add(Favorite(
                guest_id=owner,
                target_type="community_post",
                target_id=post.id,
                note="攻略收藏",
                created_at=now - timedelta(days=rng.randint(1, 90), hours=rng.randint(0, 23)),
            ))
            post.collect_count = (post.collect_count or 0) + 1
            existing_village.add(key)
            fav_count += 1

        # 给公开攻略写 1-2 条不同评论（同一篇下评论池顺序取，不重样）
        for post in rng.sample(posts, min(rng.randint(1, 2) if first_round else 0, len(posts))):
            key = (post.id, user.id)
            if key in existing_comments:
                continue
            pool = comment_pools[post.id]
            text = pool.pop() if pool else rng.choice(GENERIC_COMMENTS)
            # 评论时间不能早于发帖时间：在 [发帖时间, now) 之间随机
            floor = post.published_at or post.created_at or now
            floor = max(floor, now - timedelta(days=45))
            if floor > now:
                floor = now
            span = max(0.0, (now - floor).total_seconds())
            when = floor + timedelta(seconds=rng.uniform(0, span))
            db.add(CommunityComment(
                post_id=post.id,
                user_id=user.id,
                author_name=user.name or user.username,
                content=text,
                created_at=when,
            ))
            post.comment_count = (post.comment_count or 0) + 1
            existing_comments.add(key)
            comment_count += 1

    db.flush()

    # —— 评论点赞：按赞数分布制造差异，让「按点赞数排序」看得出效果 ——
    comments = db.query(CommunityComment).filter(CommunityComment.user_id.in_([u.id for u in users])).all()
    existing_comment_likes = {(like.comment_id, like.user_id) for like in db.query(CommunityCommentLike).all()}
    comment_like_count = reply_count = 0
    root_by_post: dict[int, list[CommunityComment]] = {}
    for c in comments:
        if not c.parent_id:
            root_by_post.setdefault(c.post_id, []).append(c)

    for post in posts:
        roots = root_by_post.get(post.id, [])
        if not roots:
            continue
        # 热门评论集中在前几条：前 3 条拿到较多赞，其余零星
        for idx, comment in enumerate(roots):
            if idx < 3:
                target = rng.randint(12, 40)
            elif idx < 8:
                target = rng.randint(3, 15)
            else:
                target = rng.choice([0, 0, 1, 1, 2, 3, 5])
            for liker in rng.sample(users, min(target, len(users))):
                key = (comment.id, liker.id)
                if key in existing_comment_likes:
                    continue
                db.add(CommunityCommentLike(comment_id=comment.id, user_id=liker.id))
                existing_comment_likes.add(key)
                comment.like_count = (comment.like_count or 0) + 1
                comment_like_count += 1

    db.flush()

    # —— 回复：部分评论下有 1-3 条回复，时间晚于原评论 ——
    reply_templates = [
        "同感，我上周也去了，体验很好。",
        "请问你是什么时候去的？人多吗？",
        "谢谢提醒，记下这个建议了。",
        "我也订了那边的民宿，期待。",
        "哈哈，被你说动了，周末就走。",
        "这条路线我也走过，确实值得。",
        "请问需要提前预约吗？",
        "照片拍得真好看，请问用什么拍的？",
        "楼主的功课做得好足，收藏了。",
        "我们也是两个人去的，节奏刚刚好。",
    ]
    for post in posts:
        roots = root_by_post.get(post.id, [])
        for comment in roots[:10]:
            if rng.random() > 0.45:
                continue
            for _ in range(rng.randint(1, 3)):
                replier = rng.choice(users)
                if replier.id == comment.user_id:
                    continue
                when = (comment.created_at or post.published_at or now) + timedelta(
                    hours=rng.randint(1, 72), minutes=rng.randint(0, 59)
                )
                when = min(when, now)
                db.add(CommunityComment(
                    post_id=post.id,
                    user_id=replier.id,
                    parent_id=comment.id,
                    reply_to_name=comment.author_name,
                    author_name=replier.name or replier.username,
                    content=rng.choice(reply_templates),
                    created_at=when,
                ))
                post.comment_count = (post.comment_count or 0) + 1
                reply_count += 1

    db.commit()

    # 按真实互动行重算计数，保证展示与数据一致（也修正旧数据里对不上的计数）
    for post in db.query(CommunityPost).all():
        post.like_count = db.query(CommunityLike).filter(CommunityLike.post_id == post.id).count()
        post.comment_count = db.query(CommunityComment).filter(CommunityComment.post_id == post.id).count()
        post.collect_count = (
            db.query(Favorite)
            .filter(Favorite.target_type == "community_post", Favorite.target_id == post.id)
            .count()
        )
    db.commit()
    print(f"新增收藏 {fav_count} 条、点赞 {like_count} 条、评论 {comment_count} 条、回复 {reply_count} 条、评论点赞 {comment_like_count} 条")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true", help="先清除脚本创建的用户及其互动")
    args = parser.parse_args()

    rng = random.Random(SEED)
    db = SessionLocal()
    try:
        if args.reset:
            reset_seed_data(db)
        create_users(db)
        seed_interactions(db, rng)
        total = db.query(UserAccount).count()
        print(f"当前账号总数：{total}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
