from typing import Any, AsyncIterator, Dict

import httpx
import json
import re

from app.core.config import get_settings
from app.services.guide_stops import clean_place_name, parse_structured_stops


def _normalize_travel_date(value: Any) -> str:
    """把大模型返回的出行日期规整为 YYYY-MM-DD；无法确定则返回空串（不追问、不调用天气）。"""
    text = str(value or "").strip()
    if not text:
        return ""
    m = re.search(r"(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})", text)
    if not m:
        return ""
    year, month, day = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if 1 <= month <= 12 and 1 <= day <= 31:
        return f"{year:04d}-{month:02d}-{day:02d}"
    return ""


# 大模型返回点位时可能使用中文/别名键；统一映射到系统内部英文字段，
# 避免出现「JSON 合法但业务字段缺失」导致抽取结果整体被丢弃（实测 deepseek-flash 常见）。
_STOP_KEY_ALIASES = {
    "place_name": ("place_name", "名称", "地点", "地点名", "地名", "景点名称", "景点", "景点名称"),
    "arrival_time": ("arrival_time", "时间", "到达时间", "建议时间", "开始时间"),
    "day": ("day", "天数"),
    "point_type": ("point_type", "类型", "点位类型"),
    "province": ("province", "省", "省份"),
    "city": ("city", "市", "城市"),
    "district": ("district", "区县", "区", "县"),
    "town": ("town", "镇街", "街道", "乡镇"),
    "address_query": ("address_query", "地址", "定位关键词", "地址关键词", "完整地址"),
    "include_in_route": ("include_in_route", "是否纳入路线", "是否核心"),
    "reason": ("reason", "说明", "理由", "备注"),
}
_STOP_LIST_KEYS = ("stops", "景点点位", "点位", "行程点位", "places", "items")


def normalize_extracted_stops(data: Any) -> list:
    """把大模型 JSON 归一化为 [{place_name, ...}]；兼容中文键名、Day1 写法和顶层列表。"""
    if isinstance(data, list):
        raw_stops = data
    elif isinstance(data, dict):
        raw_stops = next((data[k] for k in _STOP_LIST_KEYS if isinstance(data.get(k), list)), None)
    else:
        raw_stops = None
    if not isinstance(raw_stops, list):
        return []
    normalized = []
    for item in raw_stops:
        if not isinstance(item, dict):
            continue
        mapped: Dict[str, Any] = {}
        for target, aliases in _STOP_KEY_ALIASES.items():
            for alias in aliases:
                if alias in item and item[alias] not in (None, ""):
                    mapped[target] = item[alias]
                    break
        name = str(mapped.get("place_name") or "").strip()
        if not name:
            continue
        day = mapped.get("day", 1)
        m = re.search(r"(\d+)", str(day))
        mapped["day"] = int(m.group(1)) if m else 1
        flag = mapped.get("include_in_route", True)
        if isinstance(flag, str):
            mapped["include_in_route"] = flag.strip().lower() in {"是", "true", "yes", "1", "y"}
        for key in ("province", "city", "district", "town", "address_query", "reason", "arrival_time"):
            if key in mapped:
                mapped[key] = str(mapped[key]).strip()
        mapped.setdefault("point_type", "景点")
        normalized.append(mapped)
    return normalized


class LlmService:
    def __init__(self):
        self.settings = get_settings()

    def enabled(self) -> bool:
        return bool(self.settings.deepseek_api_key)

    async def structure_travel_intent(self, message: str) -> Dict[str, Any]:
        if not self.settings.deepseek_api_key:
            return self._fallback_intent(message)

        payload = {
            "model": self.settings.deepseek_model,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "你是乡村文旅 Agent 的意图解析器，只输出 JSON，字段如下："
                        '{"destination": 字符串, "days": 整数, "people": 整数, '
                        '"budget": 数字(单位元, 只填数字), "interests": 字符串数组, '
                        '"transport": "walking|driving|transit", "walking_level": "low|medium|high", '
                        '"travel_date": "出行首日的日期(YYYY-MM-DD，仅当用户明确指明具体出行日期时填写，否则留空字符串)"}。'
                        "budget 必须是纯数字，不要返回对象、不要带币种。"
                        "destination 只提取用户明确想去的主目的地；如果用户说“上海青浦附近/杭州周边/松江附近”这类区域型需求，"
                        "destination 应保留为该区域，不要因为不是平台已收录村落就留空。"
                        "如果用户只说“附近/周边/这里”且没有城市、区县、景区名或当前位置，destination 才留空。"
                        "如果目的地包含省市区县，保留这些行政区划；不要默认改成东勤村。"
                        "用户明确要求生成旅行攻略但未说天数时，days 默认 2；月份是出行时间，不是天数。"
                        "travel_date 只在用户给出「可以换算成具体年-月-日」的出行日期时才填；只说“11月/下个月/国庆”这类模糊时间一律留空。"
                    ),
                },
                {"role": "user", "content": message},
            ],
            "response_format": {"type": "json_object"},
        }
        async with httpx.AsyncClient(timeout=20) as client:
            try:
                response = await client.post(
                    f"{self.settings.deepseek_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.settings.deepseek_api_key}"},
                    json=payload,
                )
                response.raise_for_status()
                data = response.json()
                content = data["choices"][0]["message"]["content"]
            except Exception:
                return self._fallback_intent(message)
            try:
                parsed = httpx.Response(200, content=content).json()
            except Exception:
                return self._fallback_intent(message)
            return self._normalize_intent(parsed, message)

    def _normalize_intent(self, data: Dict[str, Any], message: str) -> Dict[str, Any]:
        fallback = self._fallback_intent(message)
        if not isinstance(data, dict):
            return fallback

        def as_int(value: Any, default: int) -> int:
            if isinstance(value, dict):
                value = value.get("amount") or value.get("value") or value.get("count")
            try:
                return int(float(value))
            except (TypeError, ValueError):
                return default

        def as_number(value: Any, default: float) -> float:
            if isinstance(value, dict):
                value = value.get("amount") or value.get("value")
            try:
                return float(value)
            except (TypeError, ValueError):
                return default

        interests = data.get("interests") or fallback["interests"]
        if isinstance(interests, str):
            interests = [item for item in interests.replace("，", ",").split(",") if item]
        if not isinstance(interests, list):
            interests = fallback["interests"]

        destination = data.get("destination")
        if isinstance(destination, dict):
            destination = destination.get("name") or destination.get("city") or ""

        return {
            "destination": destination or fallback["destination"],
            "days": as_int(data.get("days"), fallback["days"]),
            "people": as_int(data.get("people"), fallback["people"]),
            "budget": as_number(data.get("budget"), fallback["budget"]),
            "interests": interests,
            "transport": data.get("transport") or fallback["transport"],
            "walking_level": data.get("walking_level") or fallback["walking_level"],
            "travel_date": _normalize_travel_date(data.get("travel_date")),
        }

    async def generate_title(self, message: str) -> str:
        """用大模型为会话生成简短标题；未配置或失败时回退到截断。"""
        fallback = " ".join((message or "").split())[:20]
        if not self.settings.deepseek_api_key:
            return fallback
        payload = {
            "model": self.settings.deepseek_model,
            "messages": [
                {
                    "role": "system",
                    "content": "你是会话标题生成器。根据用户的第一句话，生成一个不超过 12 个字的中文标题，不要标点、不要引号、不要解释，只输出标题本身。",
                },
                {"role": "user", "content": message},
            ],
            "temperature": 0.3,
            "max_tokens": 512,
        }
        try:
            async with httpx.AsyncClient(timeout=12) as client:
                response = await client.post(
                    f"{self.settings.deepseek_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.settings.deepseek_api_key}"},
                    json=payload,
                )
                response.raise_for_status()
                data = response.json()
                title = (data["choices"][0]["message"]["content"] or "").strip().strip("“”\"'。.,，")
                return title[:24] or fallback
        except Exception:
            return fallback

    async def generate_place_intro(self, place_name: str, address: str = "", destination: str = "", existing: str = "") -> str:
        """为单个景点生成一段较详细的介绍（用于行程点位的「说明」/资源介绍）。

        使用讯飞星火 Spark Lite（不思考、响应快）；未配置或失败时回退到 DeepSeek。
        place_name 建议传「省市区+景点名」拼接串，让模型定位更准。
        existing 为已有的介绍内容：作为参考与事实依据，在其基础上扩写、更详细，不要丢弃原有信息。
        """
        name = (place_name or "").strip()
        if not name:
            return ""
        context = "；".join(x for x in (address, destination) if x and x != place_name)
        user = f"景点：{name}" + (f"\n所在区域：{context}" if context else "")
        if (existing or "").strip():
            user += f"\n\n【已有介绍，请在保留其事实与要点的基础上扩写、补充细节，使内容更丰富】：\n{existing.strip()[:1200]}"
        system = (
            "你在为旅行行程中的景点写「介绍」。要求：写 260~420 个字，分 4~6 句话，内容越具体越好——"
            "涵盖这个景点的看点/特色、历史或文化背景、适合的游玩方式与时间建议、"
            "以及周边值得留意的地方；语言生动、有画面感。"
            "如果用户提供了「已有介绍」，必须以其为事实依据进行扩写，不得丢弃其中已有的信息，也不要与它矛盾。"
            "不要编造门票价格、电话、精确营业时间等易过期信息；不要使用列表或小标题；"
            "不要用引号，不要解释，只输出这段介绍正文。"
        )
        text = await self._spark_chat(system, user, max_tokens=1200)
        if not text:
            text = await self._deepseek_chat(system, user, max_tokens=2048)
        return text.strip("“”\"'。.,，")[:800]

    async def generate_village_intro(self, village_context: str, existing: str = "", resource_names: list | None = None) -> str:
        """为村落生成较详细的介绍（村落简介）。使用 Spark Lite。

        existing 为已有简介，resource_names 为该村景点名（作为写作素材），
        生成时以其为参考并适当整合，内容越详细越好。
        """
        ctx = (village_context or "").strip()
        if not ctx:
            return ""
        user = f"村落：{ctx}"
        if resource_names:
            user += f"\n该村主要景点/资源：{'、'.join(resource_names[:12])}"
        if (existing or "").strip():
            user += f"\n\n【已有简介，请在保留其事实与要点的基础上扩写、补充细节】：\n{existing.strip()[:1200]}"
        system = (
            "你在为乡村文旅平台写「村落简介」。要求：写 260~420 个字，分 4~6 句话；"
            "涵盖该村落的地理位置、历史文化与民俗、代表性景观/景点、适合的游玩方式；"
            "内容具体、有画面感，越详细越好。若提供了「已有简介」或「景点列表」，"
            "须以其为事实依据进行整合扩写，不得丢弃其中已有信息，也不要与它矛盾。"
            "不要编造门票、电话、精确营业时间等易过期信息；不要使用列表或小标题；"
            "不要用引号，不要解释，只输出正文。"
        )
        text = await self._spark_chat(system, user, max_tokens=1200)
        if not text:
            text = await self._deepseek_chat(system, user, max_tokens=2048)
        return text.strip("“”\"'。.,，")[:800]

    async def generate_experiment_conclusion(self, context: str) -> str:
        """根据算法实验指标生成学术风格的结论解读（做了什么、验证了什么、体现哪些优势）。"""
        body = (context or "").strip()
        if not body:
            return ""
        system = (
            "你是乡村文旅算法研究的实验分析师。基于给定的算法对比实验数据，写一段学术风格的结论解读（中文，300~500 字）。"
            "结构：①实验目标（本次做了什么对比）；②关键发现（有哪些统计上可观察的差异，引用具体指标数值）；"
            "③结论与意义（验证了什么假设、体现了文化感知/共生规划相比基线的优势，以及局限与后续可改进方向）。"
            "语言客观、严谨，避免空话套话；数据不足时如实说明，不要编造数字。"
            "使用 Markdown，包含小标题；不要使用表情符号。"
        )
        text = await self._spark_chat(system, body, max_tokens=1600)
        if not text:
            text = await self._deepseek_chat(system, body, max_tokens=2400)
        return text.strip()

    async def rewrite_text(self, text: str, instruction: str = "") -> str:
        """按用户要求改写一段文案（Markdown 允许），用于社区攻略的 AI 润色。

        输入即「原有内容」，改写时以它为准，保留全部事实与信息，并适度丰富表达。
        """
        body = (text or "").strip()
        if not body:
            return ""
        hint = (instruction or "").strip() or "在保留原意和关键信息的前提下，让文字更通顺、更有吸引力、更有画面感，结构清晰，内容更充实。"
        system = (
            "你是中文旅行攻略的编辑。请改写用户给出的攻略文案。"
            f"要求：{hint}。必须以原文为准——保留原有的 Markdown 结构（标题、列表、表格等）与所有事实信息"
            "（地点名、时间、费用、路线等一律不得改动或删除），只优化表达并适度补充细节。"
            "不要添加解释或前后缀，只输出改写后的完整文案。"
        )
        out = await self._spark_chat(system, body, max_tokens=4096)
        if not out:
            out = await self._deepseek_chat(system, body, max_tokens=4096)
        return out

    async def generate_post_title(self, content: str) -> str:
        """根据正文生成一个吸引人的攻略标题（≤ 20 字）。"""
        body = (content or "").strip()[:2000]
        if not body:
            return ""
        system = "你是中文旅行攻略的标题编辑。根据正文生成 1 个吸引人的标题，不超过 18 个字，不要标点、不要引号、不要序号，只输出标题本身。"
        out = await self._spark_chat(system, body, max_tokens=200)
        if not out:
            out = await self._deepseek_chat(system, body, max_tokens=512)
        return out.strip().strip("“”\"'。.,，#").splitlines()[0][:24] if out else ""

    async def update_user_profile(self, existing: dict, new_inputs: list) -> dict:
        """根据新增的用户输入增量更新旅游画像，返回合并后的画像 dict（失败返回原画像）。

        画像字段：preferences(偏好)、budget_preference(预算)、transport(出行方式)、
        spot_preferences(景点喜好)、pace(行程节奏)。
        """
        import json as _json

        base = existing if isinstance(existing, dict) else {}
        recent = "\n".join(str(x).strip() for x in (new_inputs or []) if str(x).strip())[:3000]
        if not recent:
            return base
        system = (
            "你在维护一个旅行者的长期画像。给你「已有画像 JSON」和「用户最近的几条旅行需求」，"
            "请增量更新画像：只在有明确依据时新增/修改字段，无法判断的字段保持原值，不要编造。"
            "只输出更新后的完整 JSON，字段固定为："
            '{"preferences":[],"budget_preference":"","transport":"","spot_preferences":[],"pace":""}。'
            "preferences/spot_preferences 是字符串数组；budget_preference 如「中等偏紧」「人均500内」；"
            "transport 如「自驾」「高铁+步行」；pace 如「轻松慢游」「紧凑」；无法确定就留空字符串或空数组。"
        )
        user = f"已有画像：\n{_json.dumps(base, ensure_ascii=False)}\n\n用户最近的旅行需求：\n{recent}"
        out = await self._spark_chat(system, user, max_tokens=800)
        if not out:
            out = await self._deepseek_chat(system, user, max_tokens=1500)
        if not out:
            return base
        try:
            m = re.search(r"\{[\s\S]*\}", out)
            data = _json.loads(m.group(0) if m else out)
            if not isinstance(data, dict):
                return base
            merged = dict(base)
            for key, default in (("preferences", []), ("budget_preference", ""), ("transport", ""), ("spot_preferences", []), ("pace", "")):
                val = data.get(key, merged.get(key, default))
                merged[key] = val
            return merged
        except Exception:
            return base

    async def _spark_chat(self, system: str, user: str, max_tokens: int = 512) -> str:
        """讯飞星火 Spark Lite：Bearer {APIKey}:{APISecret}。失败返回空串。"""
        s = self.settings
        if not (s.spark_api_key and s.spark_api_secret):
            return ""
        try:
            async with httpx.AsyncClient(timeout=25, trust_env=False) as client:
                response = await client.post(
                    f"{s.spark_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {s.spark_api_key}:{s.spark_api_secret}", "Content-Type": "application/json"},
                    json={
                        "model": s.spark_model or "lite",
                        "messages": [
                            {"role": "system", "content": system},
                            {"role": "user", "content": user},
                        ],
                        "temperature": 0.7,
                        "max_tokens": max_tokens,
                    },
                )
                response.raise_for_status()
                data = response.json()
                if data.get("code") not in (0, None):
                    return ""
                return (data["choices"][0]["message"].get("content") or "").strip()
        except Exception:
            return ""

    async def _deepseek_chat(self, system: str, user: str, max_tokens: int = 1024, timeout_seconds: float = 30) -> str:
        """DeepSeek 兜底（推理模型，max_tokens 需留足）。失败返回空串。"""
        if not self.settings.deepseek_api_key:
            return ""
        try:
            async with httpx.AsyncClient(timeout=timeout_seconds, trust_env=False) as client:
                response = await client.post(
                    f"{self.settings.deepseek_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.settings.deepseek_api_key}"},
                    json={
                        "model": self.settings.deepseek_model,
                        "messages": [
                            {"role": "system", "content": system},
                            {"role": "user", "content": user},
                        ],
                        "temperature": 0.7,
                        "max_tokens": max_tokens,
                    },
                )
                response.raise_for_status()
                msg = (response.json().get("choices") or [{}])[0].get("message") or {}
                return (msg.get("content") or "").strip()
        except Exception:
            return ""

    async def stream_answer_with_context(self, question: str, hits: list) -> AsyncIterator[str]:
        """基于知识库片段流式生成回答。"""
        evidence = "\n\n".join(
            f"【{hit.get('document_name') or '知识库'}】\n{hit.get('content', '').strip()}" for hit in hits
        )
        if not self.settings.deepseek_api_key:
            yield "根据已审核的乡村知识库：\n" + evidence
            return
        payload = {
            "model": self.settings.deepseek_model,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "You are TourForge AI Companion, a helpful travel planner and cultural guide. "
                        "If local knowledge base excerpts are provided, prioritize them accurately. "
                        "If no local excerpts match or they are insufficient, answer directly and helpfully using your general travel knowledge "
                        "(e.g., practical itinerary, highlights, dining, and transport tips) — never refuse just because the local KB is empty. "
                        "Always reply in the same language as the user's message (English for English queries, Chinese for Chinese queries)."
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"User question: {question}\n\nLocal knowledge base excerpts:\n{evidence}"
                        if evidence
                        else question
                    ),
                },
            ],
            "temperature": 0.5,
            "max_tokens": 900,
            "stream": True,
        }
        try:
            async with httpx.AsyncClient(timeout=None) as client:
                async with client.stream(
                    "POST",
                    f"{self.settings.deepseek_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.settings.deepseek_api_key}"},
                    json=payload,
                ) as response:
                    response.raise_for_status()
                    async for line in response.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue
                        body = line[5:].strip()
                        if not body or body == "[DONE]":
                            continue
                        try:
                            chunk = json.loads(body)
                        except Exception:
                            continue
                        delta = (chunk.get("choices") or [{}])[0].get("delta", {}).get("content")
                        if delta:
                            yield delta
        except Exception:
            yield "根据已审核的乡村知识库：\n" + evidence

    async def answer_with_context(self, question: str, hits: list) -> str:
        """基于 Dify 知识库检索片段，用大模型整合成回答，并注明来源。"""
        evidence = "\n\n".join(
            f"【{hit.get('document_name') or '知识库'}】\n{hit.get('content', '').strip()}" for hit in hits
        )
        if not self.settings.deepseek_api_key:
            return "根据已审核的乡村知识库：\n" + evidence
        payload = {
            "model": self.settings.deepseek_model,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "You are TourForge AI Companion, a helpful travel planner and cultural guide. "
                        "If local knowledge base excerpts are provided, prioritize them accurately. "
                        "If no local excerpts match or they are insufficient, answer directly and helpfully using your general travel knowledge "
                        "(e.g., practical itinerary, highlights, dining, and transport tips) — never refuse just because the local KB is empty. "
                        "Always reply in the same language as the user's message (English for English queries, Chinese for Chinese queries)."
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"User question: {question}\n\nLocal knowledge base excerpts:\n{evidence}"
                        if evidence
                        else question
                    ),
                },
            ],
            "temperature": 0.5,
            "max_tokens": 800,
        }
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                response = await client.post(
                    f"{self.settings.deepseek_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.settings.deepseek_api_key}"},
                    json=payload,
                )
                response.raise_for_status()
                content = response.json()["choices"][0]["message"]["content"]
            return re.sub(r"<think(?:ing)?>.*?</think(?:ing)?>", "", content, flags=re.S | re.I).strip()
        except Exception:
            return "根据已审核的乡村知识库：\n" + evidence

    async def stream_reference_guide(
        self, destination: str, intent: Dict[str, Any], poi_candidates: list[Dict[str, Any]] | None = None
    ):
        """目的地未收录时流式生成参考攻略。产出 ("reasoning"|"answer", 文本)。"""
        if not self.settings.deepseek_api_key:
            yield ("reasoning", f"平台尚未收录「{destination}」，也没有配置大模型，无法生成参考攻略。")
            return
        days = intent.get("days", 1)
        people = intent.get("people", 2)
        budget = intent.get("budget", 600)
        interests = "、".join(intent.get("interests") or []) or "文化与自然风光"
        poi_context = "\n".join(
            f"- {item.get('name')}｜{item.get('address') or item.get('district') or destination}"
            for item in (poi_candidates or [])[:10]
        ) or "（本次没有获取到高德候选点；可依据目的地常识规划，但不要虚构具体营业时间、票价或交通时刻）"
        user_msg = str(intent.get("message") or "")
        is_en = bool(re.search(r"[A-Za-z]", user_msg)) and not bool(re.search(r"[\u4e00-\u9fff]", user_msg))
        if is_en:
            messages = [
                {"role": "system", "content": (
                    "You are an expert TourForge travel planner. Prioritize the user's request above all else. "
                    "CRITICAL: The user's request is in English. You MUST conduct BOTH your internal thinking/reasoning AND your ENTIRE final travel guide strictly in English "
                    "(translate any Chinese POI names or reference snippets into natural English, optionally with original Chinese in parentheses). "
                    "Never output Chinese headings or prose. Organize stops by geographic proximity. "
                    "Output a complete, actionable travel guide. Never fabricate ticket prices, opening hours, or transit schedules; mark unverified ticket prices as 'to be verified'. "
                    "If using Markdown tables, use valid GFM syntax with no blank lines between header, separator, and rows. "
                    "After the guide body, append a ===STOPS=== structured block with lines in format: "
                    "DayN | Time | Type | Place Name | Province | City | District | Town | Searchable Place Name | Yes/No | Reason "
                    "and close with ===END===."
                )},
                {"role": "user", "content": (
                    f"User request: {user_msg}\nDestination: {destination}; Days: {days}; Travelers: {people}; "
                    f"Budget: {budget} CNY; Interests: {interests}.\n"
                    f"Amap live POI candidates (reference only, do not force all):\n{poi_context}\n"
                    f"Reference evidence (optional context):\n{intent.get('evidence_context', '')}"
                )},
            ]
        else:
            messages = [
                {"role": "system", "content": (
                    "你是资深旅行规划师。以用户本次需求为最高优先级；高德 POI 候选只是实时地点参考，"
                    "不是固定推荐清单。按地理邻近性组织每日路线，避免一天东西两头来回奔波。"
                    "输出完整且可执行的中文攻略，不得只给几句概述或反问。不得编造营业时间、票价、交通时刻；"
                    "没有官方证据时门票价格写待核实，不能编造参考票价；餐饮住宿可列预算预留并明确不是实际报价。攻略正文结束后必须附上 ===STOPS=== 结构化点位区块，"
                    "格式为 DayN | 时间 | 类型 | 地点名 | 省 | 市 | 区县 | 镇街 | 可检索地点名 | 是/否 | 推荐理由，"
                    "只把实际安排的地点写入点位区块，行政区不确定时留空，不要伪造坐标。"
                )},
                {"role": "user", "content": (
                    f"用户需求：{user_msg}\n目的地：{destination}；天数：{days}；人数：{people}；"
                    f"预算：{budget} 元；偏好：{interests}。\n高德实时地点候选（仅供筛选，不要求全部使用）：\n{poi_context}\n参考证据（只作参考，以用户需求为准）：{intent.get('evidence_context', '')}"
                )},
                {
                    "role": "user",
                    "content": (
                        "请直接生成旅行攻略，包含概览、逐日分时段安排（每站游览时长、相邻点交通建议、费用估算）、"
                        "每日路线顺序理由、预算拆分（交通/门票/餐饮/住宿等适用项）、备选方案和出行提醒。"
                        "如果用户没有提供天数，可按需求选合理天数并说明假设；预算不足时优先给出可执行的节省方案。"
                        "建议各日集中在相邻片区，避免过度紧凑。按实际到离时间安排适用的早餐、午餐、晚餐与过夜住宿；"
                        "遵守参考证据里的餐饮住宿约束和商户名单，不能把预算预留冒充报价。完整输出正文后再追加结构化点位区块。"
                    ),
                },
            ]
        payload = {"model": self.settings.deepseek_model, "messages": messages, "temperature": 0.6, "max_tokens": 16000, "stream": True}
        async for kind, text in self._stream_chat(payload):
            yield (kind, text)

    async def _stream_chat(self, payload: Dict[str, Any]):
        """通用流式调用，逐块产出 ("reasoning"|"answer", 文本)。"""
        try:
            async with httpx.AsyncClient(timeout=None) as client:
                async with client.stream(
                    "POST",
                    f"{self.settings.deepseek_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.settings.deepseek_api_key}"},
                    json=payload,
                ) as response:
                    response.raise_for_status()
                    async for line in response.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue
                        body = line[5:].strip()
                        if not body or body == "[DONE]":
                            continue
                        try:
                            chunk = json.loads(body)
                        except Exception:
                            continue
                        delta = (chunk.get("choices") or [{}])[0].get("delta", {})
                        reasoning = delta.get("reasoning_content")
                        if reasoning:
                            yield ("reasoning", reasoning)
                        content = delta.get("content")
                        if content:
                            yield ("answer", content)
        except Exception:
            yield ("answer", "\n\n（生成中断，请稍后重试）")

    async def extract_stops(self, guide_text: str, destination: str) -> list:
        """从攻略正文中抽取结构化点位：返回 [{place_name, arrival_time, day, reason}]。"""
        structured = parse_structured_stops(guide_text)
        if structured:
            return structured
        if not self.settings.deepseek_api_key:
            return []
        # 只取回答正文：剥离推理块与 Dify 标记，避免把思考内容送进抽取
        text = re.sub(r"<think(?:ing)?>[\s\S]*?</think(?:ing)?>", "", guide_text or "", flags=re.I)
        text = re.sub(r"<think(?:ing)?>[\s\S]*$", "", text, flags=re.I)
        text = text.replace("<!--dify-deepseek-reasoning-->", "")
        # 截断只针对正文；真实攻略常超过 6k 字符（实测宏村 2 日攻略约 1.4 万字符），
        # 过短的截断会让后半程点位整体丢失。保留 12000 字符以覆盖 2–3 天行程。
        text = text.strip()[:12000]
        if not text:
            return []
        payload = {
            "model": self.settings.deepseek_model,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "从用户的旅行攻略文本中，提取所有具体的景点/停靠点位，严格使用以下英文键名，只输出一个 JSON 对象："
                        '{"stops":[{"place_name":"展示名","arrival_time":"09:30","day":1,'
                        '"point_type":"景点","province":"省","city":"市","district":"区县","town":"镇街",'
                        '"address_query":"用于地图检索的完整地址或POI名称","include_in_route":true,"reason":"一句话说明"}]}。'
                        "顶层键必须是 stops，点位键必须使用 place_name/arrival_time/day/point_type/province/city/district/town/address_query/include_in_route/reason；"
                        "不要使用中文键名，不要增加额外字段。day 为整数（Day1/第一天 = 1），arrival_time 用 HH:MM。"
                        "优先提取每日安排中时间后面紧跟的地点；若文本含结构化点位清单，以清单为准。"
                        "place_name 用可被地图检索到的规范地名（如「宏村」「南湖书院」「广富林文化遗址」），"
                        "不要包含括号说明或时间，不要编造文中没有的地点。"
                        "每个地点都要填写自己的省、市、区县、镇街；跨省市自驾时不得把全程目的地硬套到所有点。"
                        "如果目的地已经带有明确省、市、区县，且攻略不是跨省/跨市/跨区县玩法，所有点位必须继承该行政区。"
                        "如果攻略是跨省/跨市/跨区县玩法，每个点位必须填写自己真实所属行政区，避免同名 POI 被定位到不相关地区。"
                        "车站、餐厅、停车点、服务区、补给等辅助点 include_in_route 默认为 false；景点/体验/住宿默认为 true。"
                    ),
                },
                {"role": "user", "content": f"目的地：{destination}\n\n攻略正文：\n{text}"},
            ],
            "response_format": {"type": "json_object"},
            "max_tokens": 32000,
        }
        try:
            async with httpx.AsyncClient(timeout=180) as client:
                response = await client.post(
                    f"{self.settings.deepseek_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.settings.deepseek_api_key}"},
                    json=payload,
                )
                response.raise_for_status()
                content = response.json()["choices"][0]["message"]["content"]
            cleaned = re.sub(r"<think(?:ing)?>.*?</think(?:ing)?>", "", content, flags=re.S | re.I).strip()
            data = json.loads(cleaned)
            stops = normalize_extracted_stops(data)
            if isinstance(stops, list):
                result = []
                for item in stops:
                    if not isinstance(item, dict):
                        continue
                    name = clean_place_name(str(item.get("place_name") or ""))
                    if name:
                        item["place_name"] = name
                        result.append(item)
                return result
        except Exception:
            pass
        return []

    async def generate_reference_guide(self, destination: str, intent: Dict[str, Any]) -> str:
        """目的地未收录时，直接用大模型生成一份可参考的攻略。"""
        days = intent.get("days", 1)
        people = intent.get("people", 2)
        budget = intent.get("budget", 600)
        interests = "、".join(intent.get("interests") or []) or "文化与自然风光"
        if not self.settings.deepseek_api_key:
            return (
                f"# {destination} {days} 日参考行程\n\n"
                + f"**概述**：{people} 人 · {days} 天 · 预算约 {budget} 元 · 偏好 {interests}。\n\n"
                + "该目的地尚未录入平台资料，暂无法给出结构化点位。配置大模型后可自动生成完整参考攻略。"
            )
        payload = {
            "model": self.settings.deepseek_model,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "你是资深乡村与文化旅游攻略编辑。为用户的目的地生成一份可参考的中文 Markdown 旅行攻略，"
                        "包含：一句话概述、每日安排（时间/地点/建议时长/参考费用/文化说明）、费用与时长小结、温馨提示。"
                        "地点要具体合理。平台收录资源和社区攻略只是参考，不能因为平台未收录目的地或资源就拒绝推荐；"
                        "如果缺少已核验营业时间、价格或预约信息，用“参考价/以现场或官方地图为准”表达。"
                        "直接输出 Markdown 正文，不要解释。"
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"目的地：{destination}；天数：{days}；人数：{people}；预算：{budget} 元；偏好：{interests}。"
                    ),
                },
            ],
            "temperature": 0.7,
            "max_tokens": 2000,
        }
        try:
            async with httpx.AsyncClient(timeout=40) as client:
                response = await client.post(
                    f"{self.settings.deepseek_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.settings.deepseek_api_key}"},
                    json=payload,
                )
                response.raise_for_status()
                content = response.json()["choices"][0]["message"]["content"]
            cleaned = re.sub(r"<think(?:ing)?>.*?</think(?:ing)?>", "", content, flags=re.S | re.I).strip()
            return cleaned
        except Exception:
            return f"# {destination} {days} 日参考行程\n\n暂时无法生成参考攻略，请稍后重试。"

    def _fallback_intent(self, message: str) -> Dict[str, Any]:
        interests = []
        for keyword in ["非遗", "手作", "自然", "滨江", "美食", "民宿", "亲子", "拍照"]:
            if keyword in message:
                interests.append(keyword)
        if not interests:
            interests = ["非遗文化", "自然风光", "乡村美食"]
        budget = 600
        budget_match = re.search(r"预算\s*(\d+(?:\.\d+)?)", message or "")
        if budget_match:
            budget = float(budget_match.group(1))
        destination = "上海市松江区叶榭镇东勤村" if "东勤" in message or "叶榭" in message else ""
        if not destination:
            match = re.search(r"(?:去|到|前往)(?:在)?(.+?)(?:旅行|旅游|游玩|玩|攻略|度假|出行|[，,。]|$)", message or "")
            if match:
                destination = re.sub(r"^.*?(?:今年|明年|今年|\d{1,2}月)", "", match.group(1)).strip()
        days_match = re.search(r"(\d+)\s*天", message or "")
        days = int(days_match.group(1)) if days_match else (1 if "一天" in message or "一日游" in message else 2)
        return {
            "destination": destination,
            "days": days,
            "people": 2 if "两" in message or "2" in message else 1,
            "budget": budget,
            "interests": interests,
            "transport": "walking",
            "walking_level": "low" if "少走" in message or "不要走太多" in message else "medium",
            "travel_date": "",
        }

