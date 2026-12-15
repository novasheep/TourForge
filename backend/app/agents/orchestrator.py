import json
import re
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models import AgentToolCall, ChatMessage, Itinerary, UserAccount
from app.schemas.common import ChatRequest, ChatResponse, ItineraryGenerateRequest, SourceRef
from app.services.amap_service import AmapService
from app.services.destination_service import DestinationService
from app.services.dify_service import DifyService
from app.services.geo_trust_service import GeoTrustService
from app.services.guide_stops import parse_structured_stops
from app.services.llm_service import LlmService
from app.services.planning_service import PlanningService
from app.services.rag_service import RagService
from app.services.session_service import SessionService
from app.services.travel_evidence import collect_evidence, panorama_links, verify_generated_places, remove_unsupported_ticket_prices
from app.services.travel_hospitality import HOSPITALITY_RULES


class XiangjianAgent:
    def __init__(self, db: Session):
        self.db = db
        self.sessions = SessionService(db)
        self.rag = RagService(db)
        self.planner = PlanningService(db)
        self.destinations = DestinationService(db)
        self.geo = GeoTrustService(db)
        self.llm = LlmService()
        self.dify = DifyService()
        self._pending_trip_info: Dict[str, Any] = {}

    async def chat_stream(self, request: ChatRequest, guest_key: Optional[str] = None):
        """流式对话：先创建会话与用户消息，再逐块产出。

        产出 dict：{"type": "session", "session_id": int}、
        {"type": "delta", "text": str}、{"type": "done", "itinerary_id": int|None}。
        """
        session = self.sessions.get_or_create(request.session_id, guest_key or request.guest_id, request.village_id)
        # 读取上一轮追问「天数/人数」留下的待补全状态（本轮若是补充信息，用于继续规划）
        self._pending_trip_info = (session.state_json or {}).get("pending_trip_info") or {}
        self.sessions.add_message(session.id, "user", request.message, input_type=request.input_type)
        self.db.commit()
        yield {"type": "session", "session_id": session.id}

        await self._ensure_title(session, request.message)
        self.db.commit()

        # 会话管理开关：仅登录用户可配置；位置授权关闭时不获取/发送任何位置
        owner_key = guest_key or request.guest_id or ""
        user = None
        if owner_key.startswith("user:") and owner_key[5:].isdigit():
            user = self.db.get(UserAccount, int(owner_key[5:]))
        location_enabled = bool(user.location_enabled) if user else False
        session_memory_enabled = bool(user.session_memory_enabled) if user else True
        long_memory_enabled = bool(user.long_memory_enabled) if user else False

        user_location = ""
        if location_enabled:
            # 仅在用户主动开启位置授权时，才逆地理编码/使用位置
            if request.longitude and request.latitude:
                user_location = await AmapService().reverse_geocode(request.longitude, request.latitude)
            if not user_location and request.location:
                user_location = request.location.strip()

        # 会话记忆：开启时带上本会话最近几轮对话作为上下文；关闭则不引用
        session_context = ""
        if session_memory_enabled:
            recent = (
                self.db.query(ChatMessage)
                .filter(ChatMessage.session_id == session.id)
                .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
                .limit(7)  # 含刚写入的当前消息，取最近数条
                .all()
            )
            recent.reverse()
            lines = []
            for row in recent:
                text = (row.content or "").strip()
                if not text:
                    continue
                who = "用户" if row.role == "user" else "助手"
                lines.append(f"{who}：{text[:200]}")
            session_context = "\n".join(lines[-6:])[:2000]

        # 长期记忆：开启时使用用户画像，关闭则不读取
        user_profile = ""
        if long_memory_enabled and user and (user.user_profile_json or {}):
            user_profile = json.dumps(user.user_profile_json, ensure_ascii=False)[:1500]

        effective_message = self._resolve_pending_destination_message(session, request.message)

        buffer: List[str] = []
        reasoning_out: List[str] = []
        extracted_stops: List[Dict[str, Any]] = []
        head = ""  # 用于检测开头是否进入思考块的少量缓冲
        in_reasoning = False
        done_reasoning = False
        itinerary_id = None
        last_destination = ""
        evidence_refs = []
        evidence_context = ""

        def feed(text: str):
            """把一个流式分块路由为 [("reasoning"|"answer", 文本)]，思考内容实时产出。"""
            nonlocal head, in_reasoning, done_reasoning
            out: List[tuple] = []

            # 尚未进入思考块且未判定过：缓冲头部以检测 <think> 前缀
            if not in_reasoning and not done_reasoning:
                head += text
                stripped = head.lstrip()
                # 可能是 <think> 的前缀（如 "<"、"<thi"），继续等待
                if stripped and len(stripped) < 8 and "<think>".startswith(stripped.lower()):
                    return out
                m_open = re.match(r"\s*<think(?:ing)?>", head, re.I)
                if m_open:
                    in_reasoning = True
                    text = head[m_open.end():]
                    head = ""
                    if not text:
                        return out
                    # 落到下面的「正在思考中」分支处理剩余内容
                else:
                    # 没有开标签；若有孤立的闭标签，按其切分
                    end = re.search(r"</think(?:ing)?>", head, re.I)
                    if end:
                        pre = head[: end.start()]
                        rest = head[end.end():]
                        done_reasoning = True
                        head = ""
                        if pre.strip():
                            reasoning_out.append(pre)
                            out.append(("reasoning", pre))
                        if rest:
                            buffer.append(rest)
                            out.append(("answer", rest))
                        return out
                    done_reasoning = True
                    if head:
                        buffer.append(head)
                        out.append(("answer", head))
                    head = ""
                    return out

            # 正在思考中：实时转发，直到遇到闭合标签
            if in_reasoning:
                end = re.search(r"</think(?:ing)?>", text, re.I)
                if not end:
                    if text:
                        reasoning_out.append(text)
                        return [("reasoning", text)]
                    return out
                think = text[: end.start()]
                rest = text[end.end():]
                if think:
                    reasoning_out.append(think)
                    out.append(("reasoning", think))
                in_reasoning = False
                done_reasoning = True
                if rest:
                    buffer.append(rest)
                    out.append(("answer", rest))
                return out

            # 已在正文
            if text:
                buffer.append(text)
                return [("answer", text)]
            return out

        # 正文中的结构化行程区块 ===STOPS=== … ===END===：实时转发给前端，但不写入正文
        stops_mark = "===STOPS==="
        stops_end = "===END==="
        stops_head = ""
        in_stops = False
        stops_out: List[str] = []
        after_stops = False

        def raw_emit(routed):
            # 思考块 → reasoning 事件；答案 → delta 事件（前端逐块追加）
            nonlocal stops_head, in_stops, after_stops
            events = []
            for kind, value in routed:
                if kind == "reasoning":
                    # 剥离 DeepSeek 插件插入的 <!--dify-deepseek-reasoning--> 标记
                    value = value.replace("<!--dify-deepseek-reasoning-->", "")
                    if not value:
                        continue
                    events.append({"type": "reasoning", "text": value})
                    continue

                # 答案：处理结构化行程区块
                if after_stops:
                    continue  # 区块之后的内容忽略
                if not in_stops:
                    stops_head += value
                    idx = stops_head.find(stops_mark)
                    if idx == -1:
                        # 可能是标记前缀，暂存等待；或确无标记则按普通正文发出
                        if len(stops_head) < 40 and (stops_mark.startswith(stops_head) or stops_mark in stops_head):
                            continue
                        events.append({"type": "delta", "text": stops_head})
                        stops_head = ""
                        continue
                    if idx > 0:
                        events.append({"type": "delta", "text": stops_head[:idx]})
                    in_stops = True
                    stops_head = stops_head[idx + len(stops_mark):]
                    events.append({"type": "delta", "text": "\n\n"})
                    if not stops_head:
                        continue
                # 正在收集结构化区块
                stops_out.append(stops_head)
                buf = "".join(stops_out)
                end = buf.find(stops_end)
                if end == -1:
                    events.append({"type": "delta", "text": stops_head})
                else:
                    events.append({"type": "delta", "text": buf[:end]})
                    events.append({"type": "delta", "text": "\n\n"})
                    in_stops = False
                    after_stops = True
                stops_head = ""
            return events

        pending_answer_line = ""

        def emit(routed):
            # Hold incomplete lines so unsupported ticket quotes never flash on screen.
            nonlocal pending_answer_line
            events = []
            for event in raw_emit(routed):
                if event["type"] != "delta":
                    events.append(event)
                    continue
                pending_answer_line += event["text"]
                while "\n" in pending_answer_line:
                    line, pending_answer_line = pending_answer_line.split("\n", 1)
                    events.append({"type": "delta", "text": remove_unsupported_ticket_prices(line) + "\n"})
            return events

        # 思考首段缓冲：Dify 的 <!--dify-deepseek-reasoning--> 标记会被逐 token 拆散，
        # 需累积到一定长度再一次性剥离，否则单片字符串匹配不到整段标记。
        reason_head = ""
        reason_passthrough = False

        def clean_reasoning(piece: str):
            """累积首段并剥离 Dify 注释标记，返回可展示的文本增量。"""
            nonlocal reason_head, reason_passthrough
            if reason_passthrough:
                return piece
            reason_head += piece
            # Dify 标记 <!--dify-deepseek-reasoning--> 长 29 字符；缓冲到 32 字符即可完整包含
            if len(reason_head) < 32:
                return ""
            reason_passthrough = True
            cleaned = re.sub(r"<!--.*?-->", "", reason_head, flags=re.S).lstrip()
            reason_head = ""
            return cleaned

        def consume_guide(full: str) -> List[Dict[str, Any]]:
            """从工作流最终完整输出里解析 ===STOPS=== 区块。

            流式 text_chunk 不会输出该结构块，只有 workflow_finished 的 guide 里才有；
            答案正文此前已经逐块发出（且在 buffer 中），这里只补解析点位，避免重复。
            完整输出可能把思考文本一起带上，故取最后一个完整的 STOPS 区块。
            """
            if not full:
                return []
            blocks = re.findall(r"===\s*STOPS\s*===([\s\S]*?)===\s*END\s*===", full, re.I)
            if not blocks:
                return []
            return self._parse_stops(blocks[-1])

        if self._needs_itinerary(effective_message):
            intent = await self.llm.structure_travel_intent(effective_message)
            intent["message"] = effective_message
            destination_term = (intent.get("destination") or "").strip() or effective_message
            # 若本轮只是在补充「天数/人数」，用户消息里可能没有目的地（destination 回退成了原句），
            # 沿用上一轮追问时记下的目的地。
            pending_dest = (self._pending_trip_info or {}).get("destination") or ""
            if pending_dest and (intent.get("destination") or "").strip() == "":
                destination_term = pending_dest
            geo_resolution = await self.geo.resolve_destination(
                destination_term,
                effective_message,
                amap=AmapService(),
                user_location=user_location,
            )
            if geo_resolution.needs_clarification:
                answer = geo_resolution.clarification
                buffer.append(answer)
                yield {"type": "delta", "text": answer}
                self.sessions.add_message(
                    session.id,
                    "assistant",
                    answer,
                    model_name="geo-trust-clarifier",
                    source_refs=[],
                    reasoning="",
                )
                session.state_json = {
                    **(session.state_json or {}),
                    "pending_destination_resolution": {
                        "term": geo_resolution.term,
                        "candidates": geo_resolution.candidates,
                        "scope": geo_resolution.scope.to_dict(),
                    },
                }
                self.db.commit()
                yield {"type": "done", "itinerary_id": None, "stops": [], "destination": destination_term}
                return

            destination_term = geo_resolution.destination_for_planning
            last_destination = destination_term

            # 关键信息补全：目的地已明确，但缺「天数」或「人数」时先追问，避免拿默认值硬编。
            # 只从「用户消息」判断是否已给过，避免把助手自己的示例文案算作已提供。
            user_context = "\n".join(
                line for line in session_context.splitlines() if line.startswith("用户：")
            )
            missing = missing_key_trip_info(f"{user_context}\n{effective_message}")
            if missing and not re.search(r"直接生成|直接给|不要追问|别再问|无需追问", effective_message):
                answer = trip_info_clarification(missing, destination_term)
                buffer.append(answer)
                yield {"type": "delta", "text": answer}
                self.sessions.add_message(
                    session.id, "assistant", answer,
                    model_name="trip-info-clarifier", source_refs=[], reasoning="",
                )
                session.state_json = {
                    **(session.state_json or {}),
                    "pending_trip_info": {"destination": destination_term, "missing": missing},
                }
                self.db.commit()
                yield {"type": "done", "itinerary_id": None, "stops": [], "destination": destination_term}
                return

            evidence_refs, evidence_context = await collect_evidence(self.db, destination_term, effective_message)
            intent["evidence_context"] = evidence_context
            yield {"type": "evidence", "sources": evidence_refs}
            village = geo_resolution.village
            matched = bool(village)
            if not matched:
                village, matched = self.destinations.resolve(destination_term)

            if not matched:
                # 城市/区域不依赖本站资源库：用高德 POI 为工作流补充可检索候选点。
                amap = AmapService()
                area = geo_resolution.scope.city_hint or destination_term
                poi_result = await amap.search_places_live(
                    f"{destination_term} 景点", city=area, limit=10
                )
                poi_candidates = poi_result.get("results") or []
                poi_context = "\n".join(
                    f"- {item.get('name')}｜{item.get('address') or item.get('district') or destination_term}"
                    for item in poi_candidates
                )
                candidate_context = (
                    f"高德实时 POI 候选（仅供参考，按用户偏好筛选并安排相邻区域）：\n{poi_context}"
                    if poi_context else "暂无高德 POI 候选；仍须围绕用户明确目的地生成完整攻略，不得转成资料不足回复。"
                )
                if self.dify.workflow_enabled():
                    lang_rule = _language_directive(effective_message)
                    rules_block = (
                        "\nPlanning rules: Select stops based on user needs. Do not fabricate ticket prices or opening hours; mark unverified details as 'to be verified'. Use valid GFM Markdown tables (no blank lines between header and separator)."
                        if _is_english_query(effective_message)
                        else "\n" + HOSPITALITY_RULES + "\n规划约束：参考材料不是固定安排，以用户需求选择。没有官方票价证据时不得给门票金额（包括所谓参考票价）；营业、预约未知就写待核实。餐饮住宿仅列预算预留，不冒充实际报价。"
                    )
                    async for kind, text in self.dify.stream_travel_workflow(
                        message=effective_message + rules_block + lang_rule,
                        session_id=session.id,
                        guest_id=request.guest_id or "",
                        village_id=0,
                        destination=destination_term,
                        days=intent.get("days", 1),
                        people=intent.get("people", 2),
                        budget=(intent.get("budget") or 600),
                        interests=", ".join(intent.get("interests") or []),
                        itinerary_table=candidate_context + "\n\n" + evidence_context,
                        user_location=user_location,
                        user_profile=user_profile,
                        session_context=session_context,
                    ):
                        if kind == "reasoning":
                            chunk = clean_reasoning(text)
                            if chunk:
                                reasoning_out.append(chunk)
                                yield {"type": "reasoning", "text": chunk}
                        elif kind == "delta":
                            for event in emit(feed(text)):
                                yield event
                        elif kind == "guide":
                            extracted_stops.extend(consume_guide(text))
                if not buffer:
                    async for kind, text in self.llm.stream_reference_guide(
                        destination_term, intent, poi_candidates=poi_candidates
                    ):
                        if kind == "answer" and text:
                            buffer.append(text)
                        for event in emit([(kind, text)]):
                            yield event
                if not buffer:
                    days = intent.get("days", 1)
                    people = intent.get("people", 2)
                    is_en = _is_english_query(effective_message)
                    if is_en:
                        lines = [
                            f"### {destination_term} {days}-Day Itinerary Outline ({people} Travelers)\n",
                            f"Retrieved public references for **{destination_term}** (see References below).\n",
                        ]
                        if poi_candidates:
                            lines.append("**Recommended Stops (Amap POI Candidates):**")
                            for idx, p in enumerate(poi_candidates[:5], 1):
                                lines.append(f"{idx}. **{p.get('name', '')}** — {p.get('address') or destination_term}")
                            lines.append("")
                        else:
                            lines.append("- **Morning**: Arrive at the main entrance and explore key cultural landmarks.")
                            lines.append("- **Noon**: Enjoy local dining near the scenic area and take a short break.")
                            lines.append("- **Afternoon**: Stroll through the core waterfront/historic district for photography.\n")
                        if not self.llm.enabled():
                            lines.append("> Note: No LLM API key is configured yet. Configure a DeepSeek or OpenAI-compatible key in **Admin → System Settings → API Keys & Provider Configuration** (or `.env`) to enable full AI-generated guides.")
                        else:
                            lines.append("> Note: The LLM service timed out or was temporarily unavailable for this turn. Please retry to generate the full AI guide.")
                    else:
                        lines = [
                            f"### {destination_term} {days} 日参考行程框架（{people} 人）\n",
                            f"已为你检索到「{destination_term}」的相关公开参考资料（见下方参考来源）。\n",
                        ]
                        if poi_candidates:
                            lines.append("**推荐关注点位（高德 POI 候选）：**")
                            for idx, p in enumerate(poi_candidates[:5], 1):
                                lines.append(f"{idx}. **{p.get('name', '')}** — {p.get('address') or destination_term}")
                            lines.append("")
                        else:
                            lines.append("- **上午**：抵达核心景区入口，游览主要文化地标与展馆。")
                            lines.append("- **中午**：在景区周边品尝当地特色餐饮，适当休整。")
                            lines.append("- **下午**：漫步核心街区/水景片区，体验特色文创与拍照打卡。\n")
                        if not self.llm.enabled():
                            lines.append("> 提示：当前尚未配置大模型 API Key，以上为基础行程框架。管理员前往「管理后台 → 系统设置 → API 密钥与外部服务配置」（或在 `.env` 中配置）填入 DeepSeek / OpenAI 兼容密钥后，即可由内置 AI 工作流实时生成深度定制攻略。")
                        else:
                            lines.append("> 提示：大模型接口本次响应超时或暂时不可用，已先展示基础行程框架，请点击重试生成完整攻略。")
                    fallback_text = "\n".join(lines)
                    buffer.append(fallback_text)
                    yield {"type": "delta", "text": fallback_text}
            else:
                plan_req = ItineraryGenerateRequest(
                    session_id=session.id,
                    village_id=village.id,
                    destination=destination_term,
                    days=intent.get("days", 1),
                    people=intent.get("people", 2),
                    budget=(intent.get("budget") or 600),
                    interests=intent.get("interests") or ["非遗文化", "自然风光"],
                    transport=intent.get("transport", "walking"),
                    walking_level=intent.get("walking_level", "medium"),
                )
                itinerary = self.planner.generate(plan_req)
                itinerary_id = itinerary.id

                if self.dify.workflow_enabled():
                    lang_rule = _language_directive(effective_message)
                    rules_block = (
                        "\nPlanning rules: Select stops based on user needs. Do not fabricate ticket prices or opening hours; mark unverified details as 'to be verified'. Use valid GFM Markdown tables (no blank lines between header and separator)."
                        if _is_english_query(effective_message)
                        else "\n" + HOSPITALITY_RULES + "\n规划约束：参考材料不是固定安排，以用户需求选择。没有官方票价证据时不得给门票金额（包括所谓参考票价）；营业、预约未知就写待核实。餐饮住宿仅列预算预留，不冒充实际报价。"
                    )
                    async for kind, text in self.dify.stream_travel_workflow(
                        message=effective_message + rules_block + lang_rule,
                        session_id=session.id,
                        guest_id=request.guest_id or "",
                        village_id=village.id,
                        destination=plan_req.destination,
                        days=plan_req.days,
                        people=plan_req.people,
                        budget=plan_req.budget,
                        interests=", ".join(plan_req.interests),
                        itinerary_table="可调整候选行程，不是必须照抄的安排：\n" + self._itinerary_table(itinerary, plan_req.people) + "\n\n" + evidence_context,
                        user_location=user_location,
                        user_profile=user_profile,
                        session_context=session_context,
                    ):
                        if kind == "reasoning":
                            chunk = clean_reasoning(text)
                            if chunk:
                                reasoning_out.append(chunk)
                                yield {"type": "reasoning", "text": chunk}
                        elif kind == "delta":
                            for event in emit(feed(text)):
                                yield event
                        elif kind == "guide":
                            extracted_stops.extend(consume_guide(text))
                if not buffer:
                    async for kind, text in self.llm.stream_reference_guide(destination_term, intent):
                        if kind == "answer" and text:
                            buffer.append(text)
                        for event in emit([(kind, text)]):
                            yield event
                    if not buffer:
                        answer = self._format_itinerary_answer(itinerary, None)
                        buffer.append(answer)
                        yield {"type": "delta", "text": answer}
        else:
            # 文化问答：检索知识库后流式整合
            village, matched = self.destinations.resolve(effective_message)
            docs = self.rag.retrieve(effective_message, village_id=village.id) if matched else []
            hits = [{"document_name": d.title, "content": d.content, "score": 0.8} for d in docs]
            if hits or self.llm.enabled():
                async for text in self.llm.stream_answer_with_context(effective_message, hits):
                    for event in emit(feed(text)):
                        yield event
            else:
                answer = (
                    "你好！我是 TourForge AI 旅伴，可以帮你规划旅行路线、探索目的地文化或解答出行问题。\n\n"
                    "当前系统尚未配置大模型 API Key，请管理员前往「管理后台 → 系统设置 → API 密钥与外部服务配置」填入 DeepSeek 或任意 OpenAI 兼容密钥（加密保存、即刻生效）后即可开始智能对话。"
                )
                buffer.append(answer)
                yield {"type": "delta", "text": answer}

        if pending_answer_line:
            yield {"type": "delta", "text": remove_unsupported_ticket_prices(pending_answer_line)}
        final = "".join(buffer).strip()
        final = re.sub(r"===STOPS===[\s\S]*?(===END===|$)", "", final).strip()
        # 解析结构化区块中的点位（优先用工作流最终输出里的区块，其次用流式截获的）
        if not extracted_stops:
            extracted_stops = self._parse_stops("".join(stops_out))
        if last_destination:
            corrected = remove_unsupported_ticket_prices(final)
            if corrected != final:
                final = corrected
                yield {"type": "replace", "text": final}
            post_refs = await verify_generated_places(extracted_stops)
            existing_urls = {ref.get("url") for ref in evidence_refs}
            evidence_refs.extend(ref for ref in post_refs if ref["url"] not in existing_urls)
            is_en = _is_english_query(effective_message)
            footer = "\n\n### References\n" if is_en else "\n\n### 参考来源\n"
            if evidence_refs:
                footer += (
                    "The following references were retrieved for this guide; ticket prices and opening hours are subject to official announcements.\n"
                    if is_en
                    else "以下为本次检索参考，并非逐句核验结论；票价和开放状态以官方最新信息为准。\n"
                )
                for ref in evidence_refs:
                    label = ("Knowledge Base" if ref.get("kind") == "rag" else "Web Search") if is_en else ("知识库" if ref.get("kind") == "rag" else "网络检索")
                    title = str(ref["title"]).replace("[", "").replace("]", "")
                    footer += f"- [{title}]({ref['url']}) · {label}\n" if ref.get("url") else f"- {title} · {label}\n"
            else:
                footer += "本次未获取可靠网络或知识库参考，以下攻略未完成联网核验。\n"
            links = panorama_links(self.db, last_destination + " " + " ".join(str(stop.get("place_name") or "") for stop in extracted_stops))
            if links:
                footer += "\n### 目的地云游\n" + "\n".join(f"- [{link['title']}]({link['url']})" for link in links)
            final += footer
            yield {"type": "delta", "text": footer}
        self.sessions.add_message(
            session.id,
            "assistant",
            final,
            model_name="deepseek-stream",
            source_refs=evidence_refs,
            reasoning="".join(reasoning_out).strip(),
        )
        # 记录最近一条生成物，供「为这条攻略生成专属地图」使用
        if itinerary_id:
            session.state_json = {**(session.state_json or {}), "last_itinerary_id": itinerary_id}
            # 把大模型文字攻略写入行程，并在用户指明日期时附天气建议
            itinerary = self.db.get(Itinerary, itinerary_id)
            if itinerary is not None:
                self.planner.apply_guide_stops(itinerary, extracted_stops, last_destination)
                await self._attach_guide_and_weather(itinerary, final, intent)
                weather_advice = self._weather_advice(itinerary, intent)
                if weather_advice:
                    yield {"type": "delta", "text": f"\n\n{weather_advice}"}
        elif final.strip():
            session.state_json = {
                **(session.state_json or {}),
                "last_guide": final[:6000],
                "last_guide_destination": last_destination,
                "last_guide_stops": extracted_stops,
            }
        self.db.commit()

        # 长期记忆：开启时，用本次用户输入增量更新画像（不影响已发出的回复）
        if long_memory_enabled and user:
            try:
                merged = await self.llm.update_user_profile(user.user_profile_json or {}, [request.message])
                if merged:
                    user.user_profile_json = merged
                    user.profile_updated_at = datetime.now()
                    self.db.commit()
            except Exception:
                self.db.rollback()

        yield {"type": "done", "itinerary_id": itinerary_id, "stops": extracted_stops, "destination": last_destination, "sources": evidence_refs}

    @staticmethod
    def _parse_stops(block: str) -> List[Dict[str, Any]]:
        """解析工作流输出的结构化点位区块：行格式「Day1 | 09:30 | 地点名 | 说明」。"""
        return parse_structured_stops(f"===STOPS===\n{block}\n===END===")

    async def _attach_guide_and_weather(self, itinerary: Itinerary, guide_text: str, intent: Dict[str, Any]) -> None:
        """把大模型文字攻略写入行程，并在用户指明出行日期时补充高德天气建议。"""
        if guide_text and guide_text.strip():
            itinerary.guide_text = guide_text.strip()[:20000]
        travel_date = str(intent.get("travel_date") or "").strip()
        # 仅当用户明确给出可换算为具体日期的出行时间时，才调用高德天气；未说明则不调用、不追问。
        if travel_date and itinerary.items:
            first = next((i for i in itinerary.items if i.longitude and i.latitude), None)
            if first:
                try:
                    forecast = await AmapService().weather_forecast(float(first.longitude), float(first.latitude))
                    if forecast:
                        itinerary.weather_json = {"travel_date": travel_date, "forecast": forecast}
                except Exception:
                    pass
        self.db.commit()

    @staticmethod
    def _weather_advice(itinerary: Itinerary, intent: Dict[str, Any]) -> str:
        """根据行程已存的天气数据生成简短出行建议（Markdown），无数据返回空串。"""
        weather = itinerary.weather_json or {}
        casts = (weather.get("forecast") or {}).get("casts") or []
        travel_date = str(intent.get("travel_date") or weather.get("travel_date") or "").strip()
        if not casts or not travel_date:
            return ""
        days = int(intent.get("days") or 1)
        lines = [f"### 出行天气建议（{travel_date} 起，共 {days} 天）", ""]
        rainy = False
        hot = cold = False
        for cast in casts[: max(1, days)]:
            date = cast.get("date") or ""
            dw, nw = cast.get("day_weather") or "", cast.get("night_weather") or ""
            dt, nt = cast.get("day_temp", 0), cast.get("night_temp", 0)
            lines.append(f"- **{date}**：白天{dw} {dt}℃，夜间{nw} {nt}℃，风 {cast.get('day_wind') or ''}")
            if any(k in (dw + nw) for k in ("雨", "雪", "雷")): rainy = True
            if isinstance(dt, int) and dt >= 30: hot = True
            if isinstance(nt, int) and nt <= 5: cold = True
        tips = []
        if rainy: tips.append("有降雨/降雪，请携带雨具，山区注意路面湿滑")
        if hot: tips.append("白天较热，注意防晒补水、避开正午长时间户外")
        if cold: tips.append("早晚偏凉，建议携带外套")
        if tips:
            lines += ["", "**出行提示**：" + "；".join(tips) + "。"]
        return "\n".join(lines)

    async def chat(self, request: ChatRequest, guest_key: Optional[str] = None) -> ChatResponse:
        parts = []
        session_id = request.session_id or 0
        itinerary_id = None
        sources = []
        async for event in self.chat_stream(request, guest_key=guest_key):
            if event["type"] == "session":
                session_id = event["session_id"]
            elif event["type"] == "delta":
                parts.append(event["text"])
            elif event["type"] == "replace":
                parts = [event["text"]]
            elif event["type"] == "done":
                itinerary_id = event.get("itinerary_id")
                sources = event.get("sources", [])
        return ChatResponse(session_id=session_id, answer="".join(parts), itinerary_id=itinerary_id,
                            sources=[SourceRef(title=r["title"], url=r.get("url", ""), confidence=r.get("confidence", 0)) for r in sources])

    def _needs_itinerary(self, message: str) -> bool:
        text = (message or "").strip()
        lower = text.lower()
        keywords = [
            "行程", "攻略", "怎么玩", "旅游", "游玩", "旅行", "规划", "路线", "出游",
            "度假", "逛", "玩一天", "一日游", "两日游", "三日游", "两天", "三天", "几天",
            "推荐", "安排", "目的地", "古村", "古镇", "村落", "乡村", "景点", "拍照", "美食",
            "附近", "周边", "周末", "人流量", "比较火", "小众", "避开人", "本地游", "自驾",
        ]
        en_keywords = [
            "guide", "itinerary", "trip", "travel", "tour", "weekend", "one-day", "two-day",
            "three-day", "day trip", "days in", "plan", "route", "vacation", "holiday",
            "sightseeing", "visit", "attractions", "places to", "things to do",
        ]
        if any(keyword in text for keyword in keywords) or any(keyword in lower for keyword in en_keywords):
            return True
        # 上一轮刚追问过天数/人数，本轮很可能是补充信息（如「4 天 2 人」），继续按规划处理。
        if (self._pending_trip_info or {}).get("destination"):
            return True
        # Follow-up turns in a planning conversation are often terse, e.g. "那上海青浦附近".
        # Treat explicit administrative/place hints as travel-planning input instead of
        # falling into the culture-knowledge QA branch, which is intentionally evidence-bound.
        return bool(re.search(r"[\u4e00-\u9fa5]{2,12}(省|市|区|县|镇|村|古镇|景区|附近|周边)", text))

    def _resolve_pending_destination_message(self, session, message: str) -> str:
        """把用户对目的地消歧问题的序号回复转成可继续规划的自然语言。"""
        pending = (session.state_json or {}).get("pending_destination_resolution") or {}
        candidates = pending.get("candidates") or []
        text = (message or "").strip()
        if not candidates or not re.fullmatch(r"\d{1,2}", text):
            return message
        index = int(text) - 1
        if index < 0 or index >= len(candidates):
            return message
        chosen = candidates[index]
        name = chosen.get("name") or pending.get("term") or ""
        address = chosen.get("address") or "".join(
            str(chosen.get(key) or "") for key in ("province", "city", "district")
        )
        session.state_json = {k: v for k, v in (session.state_json or {}).items() if k != "pending_destination_resolution"}
        return f"我要去{address}{name}旅行，请继续规划。"

    def _missing_trip_info(self, message: str) -> bool:
        has_people = any(keyword in message for keyword in ["个人", "人去", "两人", "三人", "亲子", "一家", "情侣"])
        has_time = any(keyword in message for keyword in ["一天", "半天", "两天", "2天", "周末", "上午", "下午"])
        has_budget = "预算" in message or "元" in message or "块" in message
        has_interest = any(keyword in message for keyword in ["非遗", "手作", "自然", "美食", "亲子", "民宿", "拍照", "研学"])
        return sum([has_people, has_time, has_budget, has_interest]) < 2

    async def _record_tool(self, session_id: int, tool_name: str, arguments: Dict[str, Any], fn):
        start = time.perf_counter()
        call = AgentToolCall(session_id=session_id, tool_name=tool_name, arguments_json=arguments, status="running")
        self.db.add(call)
        self.db.flush()
        try:
            result = await fn(**arguments)
            call.status = "success"
            call.result_json = result
            return result
        except Exception as exc:
            call.status = "failed"
            call.error_message = str(exc)
            raise
        finally:
            call.elapsed_ms = int((time.perf_counter() - start) * 1000)

    async def _ensure_title(self, session, message: str) -> None:
        if (session.title or "") not in {"", "乡村文旅 Agent 会话", "新的会话"}:
            return
        if self.dify.title_enabled():
            try:
                result = await self.dify.run_title_workflow(message=message, session_id=session.id, guest_id=session.guest_id or "")
                outputs = ((result.get("data") or {}).get("outputs") or {})
                title = (outputs.get("title") or self._workflow_text(result) or "").strip()
                title = self._strip_reasoning(title).strip().strip("“”\"'。.,，")
                if title:
                    session.title = title[:24]
                    return
            except Exception:
                pass
        session.title = await self.llm.generate_title(message)

    def _itinerary_table(self, itinerary, people: int) -> str:
        lines = []
        for item in itinerary.items:
            cost = item.estimated_cost
            lines.append(f"Day{item.day} {item.arrival_time}｜{item.place_name}｜{item.duration_minutes}分钟｜{cost:.0f}元｜{item.reason}")
        summary = f"总费用约{itinerary.total_cost:.0f}元（{people}人）｜总时长{itinerary.total_minutes}分钟"
        return "\n".join(lines + [summary])

    def _format_itinerary_answer(self, itinerary, workflow: Optional[Dict[str, Any]] = None) -> str:
        markdown = self._workflow_text(workflow) if workflow else ""
        if markdown:
            return markdown
        lines = [f"已生成《{itinerary.title}》。", f"预计总费用：{itinerary.total_cost:.0f} 元，游览时长：{itinerary.total_minutes} 分钟。", ""]
        for item in itinerary.items:
            lines.append(f"{item.arrival_time}｜{item.place_name}｜{item.reason}")
        lines.append("")
        lines.append("提示：标记为需确认的体验项目不会被系统承诺可直接预约，需要经营者或管理员核验后再进入正式预约流程。")
        return "\n".join(lines)

    def _workflow_text(self, workflow: Dict[str, Any]) -> str:
        if not isinstance(workflow, dict):
            return ""
        data = workflow.get("data") if isinstance(workflow.get("data"), dict) else {}
        outputs = data.get("outputs") if isinstance(data.get("outputs"), dict) else {}
        for key in ("guide", "markdown", "itinerary", "text", "result", "answer", "output"):
            value = outputs.get(key) or data.get(key)
            if isinstance(value, str) and value.strip():
                return self._strip_reasoning(value).strip()
        return ""

    @staticmethod
    def _strip_reasoning(text: str) -> str:
        """剥离推理模型输出的 <think>...</think> 思考块。"""
        cleaned = re.sub(r"<think(?:ing)?>.*?</think(?:ing)?>", "", text, flags=re.S | re.I)
        return cleaned.strip()


def _is_english_query(text: str) -> bool:
    """判断用户输入是否以英文为主（包含英文字母且不含中文字符）。"""
    t = (text or "").strip()
    return bool(re.search(r"[A-Za-z]", t)) and not bool(re.search(r"[\u4e00-\u9fff]", t))


def _language_directive(text: str) -> str:
    """根据用户提问语言生成严格的思考与输出语言指令。"""
    if _is_english_query(text):
        return (
            "\n\n[STRICT LANGUAGE REQUIREMENT] The user's question is in English. "
            "You MUST conduct BOTH your internal thinking/reasoning process AND your entire final travel guide strictly in English "
            "(all headings, bullet points, tips, and explanations in English). Do NOT reply in Chinese."
        )
    return "\n\n[语言要求] 用户使用中文提问，请全程使用中文进行思考与攻略输出。"


def _mentions_days(text: str) -> bool:
    """是否明确提到了出行天数/时长。"""
    t = text or ""
    low = t.lower()
    if re.search(r"[0-9一二两三四五六七八九十]+ ?天", t):
        return True
    if re.search(r"\b(\d+|one|two|three|four|five|six|seven|half)[-\s]?days?\b", low):
        return True
    if any(w in low for w in ("weekend", "day trip", "overnight", "full day")):
        return True
    return any(
        w in t for w in ("一天", "半天", "一日", "两日", "二日", "三日", "一日游", "两日游", "三日游",
                          "周末", "当天", "过夜", "日游", "几天", "天数")
    )


def _mentions_people(text: str) -> bool:
    """是否明确提到了出行人数。"""
    t = text or ""
    low = t.lower()
    if re.search(r"[0-9一二两三四五六七八九十]+\s*(个|人|位|名)", t):
        return True
    if re.search(r"\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(people|persons?|travelers?|adults?|guests?|friends?)\b", low):
        return True
    if any(w in low for w in ("couple", "solo", "family", "for two", "for 2", "for three", "for 3", "for four", "for 4")):
        return True
    return any(w in t for w in ("亲子", "一家", "情侣", "双人", "独自", "一个人", "两个人", "三人", "四人",
                                 "两人", "同行", "带孩子", "带娃", "一家三口"))


def missing_key_trip_info(text: str) -> list[str]:
    """返回缺失的关键字段（既可能是 '天数' 也可能是 '人数'；为空表示信息齐全）。"""
    missing: list[str] = []
    if not _mentions_days(text):
        missing.append("天数")
    if not _mentions_people(text):
        missing.append("人数")
    return missing


def trip_info_clarification(missing: list[str], destination: str) -> str:
    """缺关键信息时的追问文案。"""
    dest = destination or "这个目的地"
    if missing == ["天数", "人数"]:
        need = "打算玩几天、大概几个人一起去"
    elif missing == ["天数"]:
        need = "打算玩几天"
    else:
        need = "大概几个人一起去"
    return (
        f"好的，去「{dest}」我来帮你规划。为了给你更合适的攻略，想先确认一下：{need}？\n"
        "你可以直接回复，例如「4 天、2 人」；预算没提的话我会按中等预算估。"
    )
