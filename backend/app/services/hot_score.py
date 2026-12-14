"""旅行攻略热度（Trending Score）计算。

参考的经典做法：
1. Hacker News 排名算法：score = (P - 1) / (T + 2)^G
   —— 用时间做衰减分母，让新增互动对「新内容」的边际贡献更大；
2. Reddit「hot」的 Wilson 置信区间思想：只有少量互动的帖子不应因为小样本
   被高估，因此对阅读量做对数压缩、对互动做开方压缩；
3. 两类信号分开加权：被动信号（阅读）与主动信号（点赞/收藏/评论）权重不同，
   评论与收藏代表更高成本的用户行为，权重高于点赞。

本项目的公式（0-100 分）：

    base   = 30·log10(1+views) + 18·sqrt(likes) + 26·sqrt(collects) + 32·sqrt(comments)
    decay  = (hours_since_publish + 2) ** -0.55
    score  = 100 · base · decay / (base · decay + 250)

- log10 压缩阅读数，避免刷浏览量把热度顶起来；
- sqrt 压缩互动数，少量点赞也能拉开差距但不会指数爆炸；
- decay 用 0.55 次幂，比 HN 的 1.8 次幂温和：旅行攻略的生命周期比新闻长，
  两周内的老帖仍能凭高互动保持可见；
- 最外层用 saturating 函数（x/(x+k)）把分数压到 0-100，便于展示与比较。

`hot_score` 在列表接口里对命中的帖子现算，不需要落库。
"""
from __future__ import annotations

import math
from datetime import datetime
from typing import Optional

W_VIEWS = 14.0
W_LIKES = 18.0
W_COLLECTS = 26.0
W_COMMENTS = 32.0
DECAY_POWER = 0.55
SATURATION_K = 120.0


def hot_score(
    views: int,
    likes: int,
    collects: int,
    comments: int,
    published_at: Optional[datetime],
    now: Optional[datetime] = None,
) -> float:
    """返回 0-100 的热度分；数据缺失时返回 0。"""
    now = now or datetime.now()
    views = max(0, int(views or 0))
    likes = max(0, int(likes or 0))
    collects = max(0, int(collects or 0))
    comments = max(0, int(comments or 0))

    base = (
        W_VIEWS * math.log10(1 + views)
        + W_LIKES * math.sqrt(likes)
        + W_COLLECTS * math.sqrt(collects)
        + W_COMMENTS * math.sqrt(comments)
    )
    if base <= 0:
        return 0.0

    published = published_at or now
    hours = max(0.0, (now - published).total_seconds() / 3600.0)
    decay = (hours + 2.0) ** (-DECAY_POWER)
    raw = base * decay
    return round(100.0 * raw / (raw + SATURATION_K), 1)


def hot_level(score: float) -> str:
    """热度分级文案，供前端标签使用。"""
    if score >= 60:
        return "爆款"
    if score >= 40:
        return "热门"
    if score >= 20:
        return "不错"
    return "新鲜"
