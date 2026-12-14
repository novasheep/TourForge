from __future__ import annotations

import random
import time
import csv
from io import StringIO
from dataclasses import dataclass
from typing import Any

from sqlalchemy.orm import Session

from app.models import ActivityAvailability, ActivitySlot, Resource, Village
from app.models.experiment import AlgorithmExperiment, AlgorithmRun, AlgorithmRunItem
from app.services.amap_service import AmapService


@dataclass
class Candidate:
    resource: Resource
    availability: ActivityAvailability | None
    slot: ActivitySlot | None
    interest_score: float
    feasible: bool
    violations: list[str]


class AlgorithmExperimentService:
    """P0 algorithm lab: same candidate set, reproducible baselines, real metrics."""

    # 算法显示名：学术化命名（中英对照），用于实验对比与论文式表述。
    SUPPORTED_ALGORITHMS = {
        "baseline_greedy_cost": "成本优先贪心基线 Cost-Greedy Baseline",
        "standard_constraint_v0": "硬约束贪心基线 Constraint-Only Baseline",
        "culture_without_culture": "消融·无文化价值 Culture-Ablation",
        "culture_aware_v0": "文化感知规划 Culture-Aware Planning",
        "symbiosis_without_balance": "消融·无均衡目标 Balance-Ablation",
        "symbiosis_v0": "乡村共生规划 Symbiosis Planning",
        "schedule_aware_v0": "时间窗感知规划 Time-Window Aware",
        "replan_min_perturbation_v0": "最小扰动重规划 Min-Perturbation Replanning",
    }

    def __init__(self, db: Session):
        self.db = db

    def scenarios(self) -> list[dict[str, Any]]:
        villages = self.db.query(Village).order_by(Village.id.asc()).limit(100).all()
        return [
            {
                "key": f"village:{village.id}",
                "name": f"{village.name} 真实资源候选集",
                "village_id": village.id,
                "dataset_version": "live_mysql",
                "description": "使用当前 MySQL 中已启用资源、开放状态与容量数据，不修改真实行程或资源。",
            }
            for village in villages
        ]

    def data_quality(self, village_id: int) -> dict[str, Any]:
        resources = (
            self.db.query(Resource)
            .filter(Resource.village_id == village_id, Resource.is_active == True)  # noqa: E712
            .order_by(Resource.id.asc())
            .all()
        )
        availability_map = {
            row.resource_id: row
            for row in self.db.query(ActivityAvailability).filter(
                ActivityAvailability.resource_id.in_([resource.id for resource in resources] or [0])
            )
        }
        total = len(resources)

        def ratio(count: int) -> float:
            return round(count / total, 4) if total else 0

        coordinate_count = sum(1 for resource in resources if resource.longitude and resource.latitude)
        verified_count = sum(1 for resource in resources if resource.verification_status in {"source_confirmed", "verified"})
        availability_count = sum(1 for resource in resources if resource.id in availability_map)
        capacity_count = sum(1 for item in availability_map.values() if item.capacity > 0)
        slot_resource_ids = {
            row.resource_id
            for row in self.db.query(ActivitySlot.resource_id).filter(
                ActivitySlot.resource_id.in_([resource.id for resource in resources] or [0])
            )
        }
        open_time_count = sum(1 for resource in resources if self._resource_has_structured_open_time(resource))
        route_ready_count = sum(
            1
            for resource in resources
            if resource.longitude
            and resource.latitude
            and resource.verification_status != "rejected"
            and not self._availability_blocked(availability_map.get(resource.id))
        )
        issues = []
        for resource in resources:
            item_issues: list[str] = []
            if not resource.longitude or not resource.latitude:
                item_issues.append("missing_coordinate")
            if resource.verification_status not in {"source_confirmed", "verified", "pending_operation"}:
                item_issues.append("low_verification")
            if resource.id not in availability_map:
                item_issues.append("missing_availability")
            if resource.open_time and not self._resource_has_structured_open_time(resource):
                item_issues.append("unstructured_open_time")
            if item_issues:
                issues.append(
                    {
                        "resource_id": resource.id,
                        "resource_name": resource.name,
                        "resource_type": resource.resource_type,
                        "issues": item_issues,
                    }
                )
        return {
            "village_id": village_id,
            "resource_count": total,
            "coordinate_coverage_ratio": ratio(coordinate_count),
            "verified_ratio": ratio(verified_count),
            "availability_coverage_ratio": ratio(availability_count),
            "capacity_configured_ratio": ratio(capacity_count),
            "slot_configured_ratio": ratio(len(slot_resource_ids)),
            "open_time_structured_ratio": ratio(open_time_count),
            "route_ready_ratio": ratio(route_ready_count),
            "issues": issues[:50],
            "definitions": {
                "coordinate_coverage_ratio": "启用资源中具备经纬度的比例。",
                "verified_ratio": "启用资源中核验状态为 source_confirmed/verified 的比例。",
                "availability_coverage_ratio": "启用资源中已有开放状态记录的比例。",
                "capacity_configured_ratio": "启用资源中配置了大于 0 容量的比例。",
                "slot_configured_ratio": "启用资源中已配置日期/场次容量的比例。",
                "open_time_structured_ratio": "启用资源中开放时间可被基础规则识别为时间段的比例。",
                "route_ready_ratio": "具备坐标、未被拒绝且未关闭/暂停/满员的资源比例。",
            },
        }

    async def repair_coordinates(self, village_id: int, limit: int = 20, dry_run: bool = True) -> dict[str, Any]:
        village = self.db.get(Village, village_id)
        resources = (
            self.db.query(Resource)
            .filter(Resource.village_id == village_id, Resource.is_active == True)  # noqa: E712
            .filter((Resource.longitude == 0) | (Resource.latitude == 0))
            .order_by(Resource.id.asc())
            .limit(max(1, min(limit, 100)))
            .all()
        )
        ctx = "".join(x for x in ((village.province, village.city, village.district, village.name) if village else ()) if x)
        city_hint = village.city if village else ""
        amap = AmapService()
        results: list[dict[str, Any]] = []
        updated = 0
        coord_cache: dict[str, Any] = {}  # 同关键词只查一次，避免重复消耗高德配额
        for resource in resources:
            keyword = f"{ctx}{resource.address or resource.name}"
            if keyword in coord_cache:
                coord = coord_cache[keyword]
            else:
                coord = await amap.search_place(keyword, city=city_hint) or await amap.geocode(keyword, city=city_hint)
                coord_cache[keyword] = coord
            item = {
                "resource_id": resource.id,
                "resource_name": resource.name,
                "keyword": keyword,
                "matched": bool(coord),
                "longitude": coord[0] if coord else 0,
                "latitude": coord[1] if coord else 0,
                "dry_run": dry_run,
            }
            if coord and not dry_run:
                resource.longitude, resource.latitude = coord
                updated += 1
            results.append(item)
        if not dry_run:
            self.db.commit()
        return {
            "village_id": village_id,
            "dry_run": dry_run,
            "checked": len(resources),
            "matched": sum(1 for item in results if item["matched"]),
            "updated": updated,
            "results": results,
        }

    def structure_open_times(self, village_id: int, limit: int = 100, dry_run: bool = True) -> dict[str, Any]:
        resources = (
            self.db.query(Resource)
            .filter(Resource.village_id == village_id, Resource.is_active == True)  # noqa: E712
            .filter(Resource.open_time != "")
            .order_by(Resource.id.asc())
            .limit(max(1, min(limit, 300)))
            .all()
        )
        results: list[dict[str, Any]] = []
        updated = 0
        for resource in resources:
            parsed = self._parse_open_time(resource.open_time or "")
            item = {
                "resource_id": resource.id,
                "resource_name": resource.name,
                "open_time": resource.open_time,
                "parsed": parsed,
                "matched": bool(parsed.get("periods")),
                "dry_run": dry_run,
            }
            if item["matched"] and not dry_run:
                resource.open_time_json = parsed
                updated += 1
            results.append(item)
        if not dry_run:
            self.db.commit()
        return {
            "village_id": village_id,
            "dry_run": dry_run,
            "checked": len(resources),
            "matched": sum(1 for item in results if item["matched"]),
            "updated": updated,
            "results": results,
        }

    async def run(self, payload: dict[str, Any], actor: dict) -> AlgorithmExperiment:
        request = self._normalize_request(payload)
        algorithms = payload.get("algorithms") or ["baseline_greedy_cost", "culture_aware_v0"]
        algorithms = [key for key in algorithms if key in self.SUPPORTED_ALGORITHMS]
        if not algorithms:
            algorithms = ["baseline_greedy_cost", "culture_aware_v0"]

        experiment = AlgorithmExperiment(
            name=payload.get("name") or "算法对比实验",
            scenario_key=payload.get("scenario_key") or f"village:{request['village_id']}",
            dataset_version="live_mysql",
            random_seed=int(payload.get("random_seed") or 42),
            config_json={
                "request": request,
                "algorithms": algorithms,
                "use_route_planning": bool(payload.get("use_route_planning")),
                "metrics_definition": self.metric_definitions(),
            },
            status="completed",
            created_by=actor.get("user_id"),
        )
        self.db.add(experiment)
        self.db.flush()

        candidates = self._load_candidates(request)
        rng = random.Random(experiment.random_seed)
        for algorithm_key in algorithms:
            started = time.perf_counter()
            try:
                result = self._plan(algorithm_key, candidates, request, rng)
                route_summary = {}
                if payload.get("use_route_planning"):
                    route_summary = await self._route_summary(result["items"], request)
                metrics = self._metrics(result["items"], candidates, request, route_summary)
                runtime_ms = round((time.perf_counter() - started) * 1000, 2)
                run = AlgorithmRun(
                    experiment_id=experiment.id,
                    algorithm_key=algorithm_key,
                    algorithm_name=self.SUPPORTED_ALGORITHMS[algorithm_key],
                    algorithm_version="p0",
                    status="completed",
                    metrics_json=metrics,
                    constraint_report_json=result["constraint_report"],
                    route_summary_json=route_summary,
                    trace_json=result["trace"],
                    result_json={"items": result["items"], "candidate_count": len(candidates)},
                    runtime_ms=runtime_ms,
                )
                self.db.add(run)
                self.db.flush()
                for item in result["items"]:
                    self.db.add(
                        AlgorithmRunItem(
                            run_id=run.id,
                            resource_id=item.get("resource_id"),
                            day=item.get("day", 1),
                            order_no=item.get("order_no", 1),
                            place_name=item.get("place_name", ""),
                            longitude=item.get("longitude", 0),
                            latitude=item.get("latitude", 0),
                            duration_minutes=item.get("duration_minutes", 45),
                            estimated_cost=item.get("estimated_cost", 0),
                            score=item.get("score", 0),
                            reason=item.get("reason", ""),
                            meta_json=item.get("meta_json", {}),
                        )
                    )
            except Exception as exc:
                self.db.add(
                    AlgorithmRun(
                        experiment_id=experiment.id,
                        algorithm_key=algorithm_key,
                        algorithm_name=self.SUPPORTED_ALGORITHMS.get(algorithm_key, algorithm_key),
                        status="failed",
                        error_message=str(exc),
                        runtime_ms=round((time.perf_counter() - started) * 1000, 2),
                    )
                )
        self.db.commit()
        await self._auto_conclusion(experiment)
        return self.get(experiment.id)

    def _auto_conclusion_enabled(self) -> bool:
        """是否在实验跑完后自动生成结论解读（默认关闭，可在系统设置开启）。"""
        from app.models import SystemSetting

        row = self.db.query(SystemSetting).filter(SystemSetting.key == "ai_algorithm_auto_conclusion").first()
        return bool(row) and str(row.value).strip().lower() in {"1", "true", "yes", "on", "是"}

    async def _auto_conclusion(self, experiment: AlgorithmExperiment) -> None:
        """实验跑完后用大模型生成结论解读并存入 config_json（仅当开关开启；失败不影响实验）。"""
        if not self._auto_conclusion_enabled():
            return
        try:
            from app.services.llm_service import LlmService

            context = self.conclusion_context(experiment.id)
            conclusion = await LlmService().generate_experiment_conclusion(context)
            if conclusion:
                experiment.config_json = {**(experiment.config_json or {}), "conclusion": conclusion}
                self.db.commit()
        except Exception:
            self.db.rollback()

    async def run_replan_scenario(self, payload: dict[str, Any], actor: dict) -> AlgorithmExperiment:
        request = self._normalize_request(payload)
        candidates = self._load_candidates(request)
        rng = random.Random(int(payload.get("random_seed") or 42))
        t0 = time.perf_counter()
        original = self._plan("culture_aware_v0", candidates, request, rng)
        original_runtime_ms = round((time.perf_counter() - t0) * 1000, 2)
        original_items = original["items"]
        blocked_id = int(payload.get("blocked_resource_id") or (original_items[0]["resource_id"] if original_items else 0))
        blocked_name = next((item["place_name"] for item in original_items if item.get("resource_id") == blocked_id), "")

        experiment = AlgorithmExperiment(
            name=payload.get("name") or "动态重规划固定场景",
            scenario_key=payload.get("scenario_key") or f"replan:village:{request['village_id']}",
            dataset_version="live_mysql",
            random_seed=int(payload.get("random_seed") or 42),
            config_json={
                "request": request,
                "event": {
                    "type": "resource_unavailable",
                    "resource_id": blocked_id,
                    "resource_name": blocked_name,
                    "reason": payload.get("reason") or "模拟经营者将活动设为满员或不可用",
                },
                "metrics_definition": self.metric_definitions(),
            },
            status="completed",
            created_by=actor.get("user_id"),
        )
        self.db.add(experiment)
        self.db.flush()

        route_original = await self._route_summary(original_items, request) if payload.get("use_route_planning") else {}
        self._persist_run(
            experiment.id,
            "original_culture_aware_v0",
            "原始文化感知方案",
            original,
            request,
            candidates,
            route_original,
            runtime_ms=original_runtime_ms,
        )

        t1 = time.perf_counter()
        replanned = self._replan_min_perturbation(candidates, request, original_items, blocked_id)
        replan_runtime_ms = round((time.perf_counter() - t1) * 1000, 2)
        route_replanned = await self._route_summary(replanned["items"], request) if payload.get("use_route_planning") else {}
        replan_run = self._persist_run(
            experiment.id,
            "replan_min_perturbation_v0",
            self.SUPPORTED_ALGORITHMS["replan_min_perturbation_v0"],
            replanned,
            request,
            candidates,
            route_replanned,
            runtime_ms=replan_runtime_ms,
        )
        replan_run.metrics_json = {
            **(replan_run.metrics_json or {}),
            **self._replan_metrics(original_items, replanned["items"], blocked_id),
        }
        self.db.commit()
        return self.get(experiment.id)

    async def run_ablation_scenario(self, payload: dict[str, Any], actor: dict) -> AlgorithmExperiment:
        payload = {
            **payload,
            "name": payload.get("name") or "文化价值与乡村共生消融实验",
            "algorithms": [
                "baseline_greedy_cost",
                "culture_without_culture",
                "culture_aware_v0",
                "symbiosis_without_balance",
                "symbiosis_v0",
            ],
        }
        experiment = await self.run(payload, actor)
        experiment.config_json = {
            **(experiment.config_json or {}),
            "ablation_design": {
                "culture_effect": ["culture_without_culture", "culture_aware_v0"],
                "symbiosis_effect": ["symbiosis_without_balance", "symbiosis_v0"],
                "note": "同一候选资源集合、同一预算/人数/偏好/随机种子下比较目标函数项变化。",
            },
        }
        self.db.commit()
        return self.get(experiment.id)

    def get(self, experiment_id: int) -> AlgorithmExperiment:
        experiment = self.db.get(AlgorithmExperiment, experiment_id)
        if not experiment:
            raise ValueError("experiment not found")
        return experiment

    def conclusion_context(self, experiment_id: int) -> str:
        """把实验的算法与指标整理成供大模型解读的文本上下文。"""
        data = self.to_response(self.get(experiment_id))
        lines = [
            f"实验名称：{data['name']}",
            f"场景：{data['scenario_key']}；数据来源：{data['dataset_version']}；随机种子：{data['random_seed']}",
            f"对比算法数：{len(data['runs'])}",
            "",
            "各算法指标：",
        ]
        for run in data["runs"]:
            m = run["metrics_json"]
            lines.append(
                f"- {run['algorithm_name']}："
                f"硬约束满足={m.get('hard_constraint_satisfied')}；"
                f"入选点位={m.get('resource_count')}；总费用={m.get('total_cost')}（预算{m.get('budget')}）；"
                f"文化价值均分={m.get('culture_score_avg')}；偏好匹配={m.get('interest_match_avg')}；"
                f"本地带动均分={m.get('local_benefit_avg')}；长尾占比={m.get('long_tail_ratio')}；"
                f"排程可行={m.get('schedule_feasible')}；排程违规={m.get('schedule_violation_count')}；"
                f"路线状态={m.get('route_status')}；运行耗时={run.get('runtime_ms')}ms"
            )
        if isinstance(data.get("config_json"), dict) and data["config_json"].get("ablation_design"):
            lines += ["", f"消融设计：{data['config_json']['ablation_design']}"]
        return "\n".join(lines)

    def list_experiments(self, limit: int = 20, scenario_key: str = "", status: str = "") -> list[dict[str, Any]]:
        query = self.db.query(AlgorithmExperiment)
        if scenario_key:
            query = query.filter(AlgorithmExperiment.scenario_key == scenario_key)
        if status:
            query = query.filter(AlgorithmExperiment.status == status)
        experiments = query.order_by(AlgorithmExperiment.created_at.desc(), AlgorithmExperiment.id.desc()).limit(max(1, min(limit, 100))).all()
        return [self._experiment_out(experiment, include_runs=False) for experiment in experiments]

    def export(self, experiment_id: int) -> dict[str, Any]:
        experiment = self.get(experiment_id)
        runs = self.db.query(AlgorithmRun).filter(AlgorithmRun.experiment_id == experiment.id).order_by(AlgorithmRun.id.asc()).all()
        return {
            "experiment": self._experiment_out(experiment, include_runs=False),
            "runs": [self._run_out(run) for run in runs],
        }

    def export_csv(self, experiment_id: int) -> str:
        export = self.export(experiment_id)
        buffer = StringIO()
        writer = csv.writer(buffer)
        writer.writerow(
            [
                "experiment_id",
                "experiment_name",
                "scenario_key",
                "dataset_version",
                "random_seed",
                "run_id",
                "algorithm_key",
                "algorithm_name",
                "status",
                "runtime_ms",
                "resource_count",
                "hard_constraint_satisfied",
                "total_cost",
                "budget",
                "budget_used_ratio",
                "culture_score_avg",
                "interest_match_avg",
                "local_benefit_avg",
                "long_tail_ratio",
                "coordinate_coverage_ratio",
                "slot_usage_ratio",
                "time_window_coverage_ratio",
                "schedule_feasible",
                "schedule_violation_count",
                "route_status",
                "route_duration_minutes",
                "item_order",
                "resource_id",
                "place_name",
                "estimated_cost",
                "duration_minutes",
                "score",
                "time_window_start",
                "time_window_end",
            ]
        )
        experiment = export["experiment"]
        for run in export["runs"]:
            metrics = run.get("metrics_json") or {}
            items = run.get("items") or []
            if not items:
                writer.writerow(self._csv_run_prefix(experiment, run, metrics) + ["", "", "", "", "", "", "", ""])
                continue
            for item in items:
                meta = item.get("meta_json") or {}
                window = meta.get("time_window") or {}
                writer.writerow(
                    self._csv_run_prefix(experiment, run, metrics)
                    + [
                        item.get("order_no"),
                        item.get("resource_id"),
                        item.get("place_name"),
                        item.get("estimated_cost"),
                        item.get("duration_minutes"),
                        item.get("score"),
                        window.get("start", ""),
                        window.get("end", ""),
                    ]
                )
        return buffer.getvalue()

    def _csv_run_prefix(self, experiment: dict[str, Any], run: dict[str, Any], metrics: dict[str, Any]) -> list[Any]:
        return [
            experiment.get("id"),
            experiment.get("name"),
            experiment.get("scenario_key"),
            experiment.get("dataset_version"),
            experiment.get("random_seed"),
            run.get("id"),
            run.get("algorithm_key"),
            run.get("algorithm_name"),
            run.get("status"),
            run.get("runtime_ms"),
            metrics.get("resource_count"),
            metrics.get("hard_constraint_satisfied"),
            metrics.get("total_cost"),
            metrics.get("budget"),
            metrics.get("budget_used_ratio"),
            metrics.get("culture_score_avg"),
            metrics.get("interest_match_avg"),
            metrics.get("local_benefit_avg"),
            metrics.get("long_tail_ratio"),
            metrics.get("coordinate_coverage_ratio"),
            metrics.get("slot_usage_ratio"),
            metrics.get("time_window_coverage_ratio"),
            metrics.get("schedule_feasible"),
            metrics.get("schedule_violation_count"),
            metrics.get("route_status"),
            metrics.get("route_duration_minutes"),
        ]

    def _persist_run(
        self,
        experiment_id: int,
        algorithm_key: str,
        algorithm_name: str,
        result: dict[str, Any],
        request: dict[str, Any],
        candidates: list[Candidate],
        route_summary: dict[str, Any],
        runtime_ms: float,
    ) -> AlgorithmRun:
        metrics = self._metrics(result["items"], candidates, request, route_summary)
        run = AlgorithmRun(
            experiment_id=experiment_id,
            algorithm_key=algorithm_key,
            algorithm_name=algorithm_name,
            algorithm_version="p1",
            status="completed",
            metrics_json=metrics,
            constraint_report_json=result["constraint_report"],
            route_summary_json=route_summary,
            trace_json=result["trace"],
            result_json={"items": result["items"], "candidate_count": len(candidates)},
            runtime_ms=runtime_ms,
        )
        self.db.add(run)
        self.db.flush()
        for item in result["items"]:
            self.db.add(
                AlgorithmRunItem(
                    run_id=run.id,
                    resource_id=item.get("resource_id"),
                    day=item.get("day", 1),
                    order_no=item.get("order_no", 1),
                    place_name=item.get("place_name", ""),
                    longitude=item.get("longitude", 0),
                    latitude=item.get("latitude", 0),
                    duration_minutes=item.get("duration_minutes", 45),
                    estimated_cost=item.get("estimated_cost", 0),
                    score=item.get("score", 0),
                    reason=item.get("reason", ""),
                    meta_json=item.get("meta_json", {}),
                )
            )
        return run

    def to_response(self, experiment: AlgorithmExperiment) -> dict[str, Any]:
        return self._experiment_out(experiment, include_runs=True)

    def metric_definitions(self) -> dict[str, str]:
        return {
            "hard_constraint_satisfied": "预算、容量、开放状态、资源启用与核验状态均无硬约束违规时为「满足」。",
            "total_cost": "入选资源的单人费用按出行人数汇总。",
            "total_minutes": "入选资源建议游玩时长之和，不含交通耗时。",
            "culture_score_avg": "入选资源文化价值评分的平均值。",
            "interest_match_avg": "资源标签、名称、描述与用户偏好关键词的匹配得分平均值。",
            "local_benefit_avg": "入选资源本地带动评分的平均值。",
            "long_tail_ratio": "入选资源中「本地带动评分较高（≥0.7）」或「待运营确认」类资源的占比。",
            "coordinate_coverage_ratio": "入选资源中具备经纬度的比例；路线规划依赖该指标。",
            "route_duration_minutes": "启用高德路线规划后，相邻点真实交通耗时汇总；未启用时为 0。",
            "slot_usage_ratio": "指定出行日期时，入选资源中命中可用活动场次的比例；未指定日期时为 0。",
            "time_window_coverage_ratio": "入选资源中具备可用场次或结构化开放时间窗的比例。",
            "schedule_feasible": "开启路线规划后，按点位顺序叠加真实交通耗时和游玩时长，是否仍满足各点位时间窗；无可用时间窗时为「未校验」（不参与硬约束判定）。",
            "schedule_violation_count": "路线排程校验中到达过晚或游玩结束超出时间窗的违规数量；无时间窗时为 0。",
            "schedule_reordered": "算法是否主动根据时间窗对点位顺序做过重排。",
            "standard_constraint_baseline": "标准约束规划基线只使用硬约束、时间窗、成本与偏好，不使用文化价值或共生加权。",
            "preserved_resource_ratio": "动态重规划中，未受影响资源被保留的比例。",
            "perturbation_count": "动态重规划前后变化的点位数量，越小表示对原行程扰动越低。",
        }

    def _availability_blocked(self, availability: ActivityAvailability | None) -> bool:
        return bool(availability and availability.status in {"closed", "paused", "full"})

    def _resource_has_structured_open_time(self, resource: Resource) -> bool:
        if resource.open_time_json and (resource.open_time_json or {}).get("periods"):
            return True
        return bool(self._parse_open_time(resource.open_time or "").get("periods"))

    def _parse_open_time(self, open_time: str) -> dict[str, Any]:
        text = (open_time or "").strip()
        if not text:
            return {}
        import re

        periods = []
        pattern = re.compile(r"([01]?\d|2[0-3])[:：]([0-5]\d)\s*[-~—至到]\s*([01]?\d|2[0-3])[:：]([0-5]\d)")
        for match in pattern.finditer(text):
            start = f"{int(match.group(1)):02d}:{match.group(2)}"
            end = f"{int(match.group(3)):02d}:{match.group(4)}"
            periods.append({"start": start, "end": end})
        if not periods:
            return {}
        return {"periods": periods, "source_text": text, "parser": "basic_time_range_v1"}

    def _normalize_request(self, payload: dict[str, Any]) -> dict[str, Any]:
        request = payload.get("request") or {}
        # 顶层字段优先（接口直接传顶层），其次 request 包装层，最后才是默认值
        interests_raw = payload.get("interests") if payload.get("interests") is not None else request.get("interests")
        return {
            "village_id": int(request.get("village_id") or payload.get("village_id") or 1),
            "days": max(1, int(request.get("days") or payload.get("days") or 1)),
            "people": max(1, int(request.get("people") or payload.get("people") or 2)),
            "budget": float(request.get("budget") or payload.get("budget") or 600),
            "interests": [str(x).strip() for x in (interests_raw or ["非遗文化", "自然风光"]) if str(x).strip()],
            "transport": str(request.get("transport") or payload.get("transport") or "driving"),
            "travel_date": str(request.get("travel_date") or payload.get("travel_date") or "").strip(),
            "max_items": max(1, min(12, int(request.get("max_items") or payload.get("max_items") or 5))),
        }

    def _load_candidates(self, request: dict[str, Any]) -> list[Candidate]:
        resources = (
            self.db.query(Resource)
            .filter(Resource.village_id == request["village_id"], Resource.is_active == True)  # noqa: E712
            .order_by(Resource.id.asc())
            .all()
        )
        availability_map = {
            row.resource_id: row
            for row in self.db.query(ActivityAvailability).filter(
                ActivityAvailability.resource_id.in_([resource.id for resource in resources] or [0])
            )
        }
        slot_map: dict[int, list[ActivitySlot]] = {}
        if request.get("travel_date"):
            for slot in (
                self.db.query(ActivitySlot)
                .filter(
                    ActivitySlot.resource_id.in_([resource.id for resource in resources] or [0]),
                    ActivitySlot.slot_date == request["travel_date"],
                )
                .order_by(ActivitySlot.resource_id.asc(), ActivitySlot.start_time.asc(), ActivitySlot.id.asc())
                .all()
            ):
                slot_map.setdefault(slot.resource_id, []).append(slot)
        return [self._candidate(resource, availability_map.get(resource.id), slot_map.get(resource.id, []), request) for resource in resources]

    def _candidate(self, resource: Resource, availability: ActivityAvailability | None, slots: list[ActivitySlot], request: dict[str, Any]) -> Candidate:
        violations: list[str] = []
        if resource.verification_status == "rejected":
            violations.append("resource_rejected")
        if availability and availability.status in {"closed", "paused", "full"}:
            violations.append(f"availability_{availability.status}")
        if availability and availability.capacity > 0 and availability.remaining < request["people"]:
            violations.append("capacity_insufficient")
        selected_slot = self._select_slot(slots, request["people"])
        if slots and not selected_slot:
            statuses = {slot.status for slot in slots}
            if statuses <= {"closed", "paused", "full"}:
                violations.append("slot_unavailable")
            else:
                violations.append("slot_capacity_insufficient")
        if selected_slot and not self._slot_fits_duration(selected_slot, resource.duration_minutes):
            violations.append("slot_time_window_too_short")
        if not selected_slot and not slots and self._time_windows(resource):
            if not self._time_window_fits_duration(resource, resource.duration_minutes):
                violations.append("time_window_too_short")
        if resource.estimated_cost * request["people"] > request["budget"]:
            violations.append("single_resource_over_budget")
        return Candidate(
            resource=resource,
            availability=availability,
            slot=selected_slot,
            interest_score=self._interest_score(resource, request["interests"]),
            feasible=not violations,
            violations=violations,
        )

    def _select_slot(self, slots: list[ActivitySlot], people: int) -> ActivitySlot | None:
        for slot in slots:
            if slot.status != "open":
                continue
            if slot.capacity > 0 and slot.remaining < people:
                continue
            return slot
        return None

    def _plan(self, algorithm_key: str, candidates: list[Candidate], request: dict[str, Any], rng: random.Random) -> dict[str, Any]:
        feasible = [candidate for candidate in candidates if candidate.feasible]
        trace: list[dict[str, Any]] = []
        spent = 0.0
        selected: list[Candidate] = []
        for step, candidate in enumerate(self._ordered_candidates(algorithm_key, feasible, rng), start=1):
            cost = candidate.resource.estimated_cost * request["people"]
            if spent + cost > request["budget"]:
                trace.append({"step": step, "resource_id": candidate.resource.id, "action": "skip_budget", "score": self._score(algorithm_key, candidate)})
                continue
            selected.append(candidate)
            spent += cost
            trace.append({"step": step, "resource_id": candidate.resource.id, "action": "select", "score": self._score(algorithm_key, candidate)})
            if len(selected) >= request["max_items"]:
                break
        if algorithm_key == "baseline_greedy_cost":
            selected = sorted(selected, key=lambda c: (c.resource.estimated_cost, rng.random()))
        reordered = False
        if algorithm_key == "schedule_aware_v0":
            before = [candidate.resource.id for candidate in selected]
            selected = self._order_by_time_window(selected)
            after = [candidate.resource.id for candidate in selected]
            if before != after:
                reordered = True
                trace.append({"action": "reorder_time_window", "before": before, "after": after})
        items = [self._item(candidate, index + 1, request, algorithm_key) for index, candidate in enumerate(selected)]
        if reordered:
            for item in items:
                item.setdefault("meta_json", {})["schedule_reordered"] = True
        return {
            "items": items,
            "constraint_report": self._constraint_report(items, candidates, request),
            "trace": {
                "kind": "selection_log",
                "candidate_summary": self._candidate_summary(candidates),
                "events": trace,
            },
        }

    def _candidate_summary(self, candidates: list[Candidate]) -> dict[str, Any]:
        violation_counts: dict[str, int] = {}
        for candidate in candidates:
            for violation in candidate.violations:
                violation_counts[violation] = violation_counts.get(violation, 0) + 1
        return {
            "total": len(candidates),
            "feasible": sum(1 for candidate in candidates if candidate.feasible),
            "infeasible": sum(1 for candidate in candidates if not candidate.feasible),
            "violation_counts": violation_counts,
            "violation_count_semantics": "A candidate may match multiple violation reasons; counts are non-exclusive.",
        }

    def _ordered_candidates(self, algorithm_key: str, candidates: list[Candidate], rng: random.Random) -> list[Candidate]:
        if algorithm_key == "standard_constraint_v0":
            return sorted(
                candidates,
                key=lambda c: (
                    self._window_start_minutes(c),
                    c.resource.estimated_cost,
                    -c.interest_score,
                    c.resource.id,
                ),
            )
        return sorted(candidates, key=lambda c: (self._score(algorithm_key, c), rng.random()), reverse=True)

    def _replan_min_perturbation(self, candidates: list[Candidate], request: dict[str, Any], original_items: list[dict[str, Any]], blocked_id: int) -> dict[str, Any]:
        selected: list[Candidate] = []
        trace: list[dict[str, Any]] = []
        spent = 0.0
        original_ids = [int(item["resource_id"]) for item in original_items if item.get("resource_id")]
        candidate_by_id = {candidate.resource.id: candidate for candidate in candidates}
        for rid in original_ids:
            candidate = candidate_by_id.get(rid)
            if not candidate:
                continue
            if rid == blocked_id:
                trace.append({"resource_id": rid, "action": "drop_blocked", "reason": "resource_unavailable"})
                continue
            if not candidate.feasible:
                trace.append({"resource_id": rid, "action": "drop_infeasible", "violations": candidate.violations})
                continue
            cost = candidate.resource.estimated_cost * request["people"]
            if spent + cost <= request["budget"]:
                selected.append(candidate)
                spent += cost
                trace.append({"resource_id": rid, "action": "preserve", "score": self._score("culture_aware_v0", candidate)})

        for candidate in sorted(candidates, key=lambda c: self._score("symbiosis_v0", c), reverse=True):
            if len(selected) >= request["max_items"]:
                break
            if candidate.resource.id == blocked_id or candidate.resource.id in {c.resource.id for c in selected}:
                continue
            if not candidate.feasible:
                continue
            cost = candidate.resource.estimated_cost * request["people"]
            if spent + cost > request["budget"]:
                continue
            selected.append(candidate)
            spent += cost
            trace.append({"resource_id": candidate.resource.id, "action": "replace", "score": self._score("symbiosis_v0", candidate)})

        items = [self._item(candidate, index + 1, request, "replan_min_perturbation_v0") for index, candidate in enumerate(selected)]
        for item in items:
            if item.get("resource_id") not in original_ids:
                item["reason"] = f"替代受影响资源后加入：{item['reason']}"
        return {
            "items": items,
            "constraint_report": self._constraint_report(items, candidates, request),
            "trace": {
                "kind": "replan_log",
                "blocked_resource_id": blocked_id,
                "candidate_summary": self._candidate_summary(candidates),
                "events": trace,
            },
        }

    def _replan_metrics(self, original_items: list[dict[str, Any]], replanned_items: list[dict[str, Any]], blocked_id: int) -> dict[str, Any]:
        original_ids = [int(item["resource_id"]) for item in original_items if item.get("resource_id")]
        replanned_ids = [int(item["resource_id"]) for item in replanned_items if item.get("resource_id")]
        unaffected = [rid for rid in original_ids if rid != blocked_id]
        preserved = [rid for rid in unaffected if rid in replanned_ids]
        changed_positions = sum(
            1
            for index in range(max(len(original_ids), len(replanned_ids)))
            if (original_ids[index] if index < len(original_ids) else None) != (replanned_ids[index] if index < len(replanned_ids) else None)
        )
        return {
            "blocked_resource_id": blocked_id,
            "preserved_resource_ratio": round(len(preserved) / len(unaffected), 4) if unaffected else 1,
            "perturbation_count": changed_positions,
            "replan_success": blocked_id not in replanned_ids and bool(replanned_ids),
        }

    def _score(self, algorithm_key: str, candidate: Candidate) -> float:
        return sum(self._score_components(algorithm_key, candidate).values())

    def _score_components(self, algorithm_key: str, candidate: Candidate) -> dict[str, float]:
        resource = candidate.resource
        cost_penalty = (resource.estimated_cost or 0) / 300
        if algorithm_key == "baseline_greedy_cost":
            # 低成本贪心基线：成本惩罚显著高于偏好，才符合「低成本优先」的定义。
            return {"interest": candidate.interest_score * 1.0, "cost_penalty": -cost_penalty * 3}
        if algorithm_key == "standard_constraint_v0":
            window_penalty = self._window_start_minutes(candidate) / (24 * 60)
            return {"interest": candidate.interest_score * 1.2, "cost_penalty": -cost_penalty, "time_window_penalty": -window_penalty}
        if algorithm_key == "culture_without_culture":
            return {"interest": candidate.interest_score * 2, "local_benefit": resource.local_benefit_score, "cost_penalty": -cost_penalty}
        if algorithm_key == "symbiosis_without_balance":
            return {"interest": candidate.interest_score * 2, "culture": resource.culture_score * 1.6, "cost_penalty": -cost_penalty}
        if algorithm_key == "symbiosis_v0":
            # 与文化感知方案唯一区别是更强的资源均衡（local_benefit）权重，保证共生消融可对照。
            return {"interest": candidate.interest_score * 2, "culture": resource.culture_score * 1.6, "local_benefit": resource.local_benefit_score * 2.6, "cost_penalty": -cost_penalty}
        if algorithm_key == "replan_min_perturbation_v0":
            return {"interest": candidate.interest_score * 2, "culture": resource.culture_score * 1.3, "local_benefit": resource.local_benefit_score * 1.2, "cost_penalty": -cost_penalty}
        if algorithm_key == "schedule_aware_v0":
            window_bonus = 0.4 if self._time_window_meta(candidate) else 0
            return {"interest": candidate.interest_score * 2, "culture": resource.culture_score * 1.4, "local_benefit": resource.local_benefit_score, "cost_penalty": -cost_penalty, "time_window_bonus": window_bonus}
        return {"interest": candidate.interest_score * 2, "culture": resource.culture_score * 1.6, "local_benefit": resource.local_benefit_score, "cost_penalty": -cost_penalty}

    def _item(self, candidate: Candidate, order_no: int, request: dict[str, Any], algorithm_key: str) -> dict[str, Any]:
        resource = candidate.resource
        return {
            "resource_id": resource.id,
            "day": min(request["days"], 1 + (order_no - 1) // 5),
            "order_no": order_no,
            "place_name": resource.name,
            "longitude": resource.longitude,
            "latitude": resource.latitude,
            "duration_minutes": resource.duration_minutes,
            "estimated_cost": resource.estimated_cost * request["people"],
            "score": round(self._score(algorithm_key, candidate), 4),
            "reason": f"匹配偏好 {', '.join(request['interests'][:3])}；文化分 {resource.culture_score:.2f}。",
            "meta_json": {
                "resource_type": resource.resource_type,
                "tags": resource.tags or [],
                "verification_status": resource.verification_status,
                "source_url": resource.source_url or "",
                "data_origin": "mysql_resource_snapshot",
                "availability_status": candidate.availability.status if candidate.availability else "unknown",
                "selected_slot": self._slot_meta(candidate.slot),
                "time_window": self._time_window_meta(candidate),
                "score_components": self._score_components(algorithm_key, candidate),
                "interest_score": candidate.interest_score,
                "culture_score": resource.culture_score,
                "local_benefit_score": resource.local_benefit_score,
            },
        }

    def _slot_meta(self, slot: ActivitySlot | None) -> dict[str, Any] | None:
        if not slot:
            return None
        return {
            "id": slot.id,
            "slot_date": slot.slot_date,
            "start_time": slot.start_time,
            "end_time": slot.end_time,
            "capacity": slot.capacity,
            "remaining": slot.remaining,
            "status": slot.status,
        }

    def _order_by_time_window(self, selected: list[Candidate]) -> list[Candidate]:
        def key(candidate: Candidate) -> tuple[int, float, int]:
            start = self._window_start_minutes(candidate)
            return (start, -self._score("schedule_aware_v0", candidate), candidate.resource.id)

        return sorted(selected, key=key)

    def _window_start_minutes(self, candidate: Candidate) -> int:
        window = self._time_window_meta(candidate)
        start = self._clock_minutes((window or {}).get("start") or "")
        return start if start is not None else 24 * 60 + candidate.resource.id

    def _metrics(self, items: list[dict[str, Any]], candidates: list[Candidate], request: dict[str, Any], route_summary: dict[str, Any]) -> dict[str, Any]:
        total_cost = sum(item.get("estimated_cost", 0) for item in items)
        total_minutes = sum(item.get("duration_minutes", 0) for item in items)
        selected_ids = {item.get("resource_id") for item in items}
        selected = [candidate for candidate in candidates if candidate.resource.id in selected_ids]
        violations = [candidate for candidate in selected if candidate.violations]
        schedule_report = route_summary.get("schedule_report") or {}
        schedule_feasible = schedule_report.get("feasible")
        def avg(values: list[float]) -> float:
            return round(sum(values) / len(values), 4) if values else 0
        return {
            "hard_constraint_satisfied": not violations and total_cost <= request["budget"] and schedule_feasible is not False,
            "resource_count": len(items),
            "candidate_count": len(candidates),
            "feasible_candidate_count": sum(1 for candidate in candidates if candidate.feasible),
            "total_cost": round(total_cost, 2),
            "budget": request["budget"],
            "budget_used_ratio": round(total_cost / request["budget"], 4) if request["budget"] else 0,
            "total_minutes": total_minutes,
            "culture_score_avg": avg([c.resource.culture_score for c in selected]),
            "interest_match_avg": avg([c.interest_score for c in selected]),
            "local_benefit_avg": avg([c.resource.local_benefit_score for c in selected]),
            "long_tail_ratio": round(
                sum(1 for c in selected if c.resource.local_benefit_score >= 0.7 or c.resource.verification_status == "pending_operation") / len(selected),
                4,
            ) if selected else 0,
            "coordinate_coverage_ratio": round(sum(1 for c in selected if c.resource.longitude and c.resource.latitude) / len(selected), 4) if selected else 0,
            "slot_usage_ratio": round(sum(1 for c in selected if c.slot) / len(selected), 4) if selected else 0,
            "route_status": route_summary.get("status") or "not_requested",
            "route_distance_meters": route_summary.get("total_distance_meters", 0),
            "route_duration_minutes": route_summary.get("total_duration_minutes", 0),
            "time_window_coverage_ratio": round(
                sum(1 for item in items if ((item.get("meta_json") or {}).get("time_window")) is not None) / len(items),
                4,
            ) if items else 0,
            "schedule_feasible": schedule_feasible if schedule_feasible is not None else "not_checked",
            "schedule_violation_count": len(schedule_report.get("violations") or []),
            "schedule_reordered": any((item.get("meta_json") or {}).get("schedule_reordered") for item in items),
        }

    def _constraint_report(self, items: list[dict[str, Any]], candidates: list[Candidate], request: dict[str, Any]) -> dict[str, Any]:
        selected_ids = {item.get("resource_id") for item in items}
        selected = [candidate for candidate in candidates if candidate.resource.id in selected_ids]
        violations = [
            {"resource_id": c.resource.id, "resource_name": c.resource.name, "violations": c.violations}
            for c in selected
            if c.violations
        ]
        return {
            "budget_ok": sum(item.get("estimated_cost", 0) for item in items) <= request["budget"],
            "availability_ok": not any(v for v in violations if any(str(x).startswith("availability_") for x in v["violations"])),
            "capacity_ok": not any(v for v in violations if "capacity_insufficient" in v["violations"]),
            "slot_ok": not any(v for v in violations if any(str(x).startswith("slot_") for x in v["violations"])),
            "time_window_ok": not any(v for v in violations if any("time_window" in str(x) for x in v["violations"])),
            "coordinate_ok": all(item.get("longitude") and item.get("latitude") for item in items) if items else False,
            "violations": violations,
        }

    async def _route_summary(self, items: list[dict[str, Any]], request: dict[str, Any]) -> dict[str, Any]:
        # 有坐标的点位及其在 items 中的原始下标（用于把相邻路段对齐到点位）。
        located = [(index, item) for index, item in enumerate(items) if item.get("longitude") and item.get("latitude")]
        points = [
            {"name": item["place_name"], "longitude": item["longitude"], "latitude": item["latitude"]}
            for _, item in located
        ]
        if len(points) < 2:
            # 单点或无可定位点：无需调用高德，直接返回空路线并做排程检查。
            route_summary: dict[str, Any] = {
                "status": "not_required",
                "provider": "none",
                "legs": [],
                "total_distance_meters": 0,
                "total_duration_seconds": 0,
                "total_duration_minutes": 0,
            }
            route_summary["schedule_report"] = self._schedule_report(items, {})
            return route_summary
        # 去掉相邻的重复坐标（例如餐厅就位于酒店内），避免高德对同起终点规划失败
        deduped: list[dict[str, Any]] = []
        for point in points:
            if deduped and abs(point["longitude"] - deduped[-1]["longitude"]) < 1e-6 and abs(point["latitude"] - deduped[-1]["latitude"]) < 1e-6:
                continue
            deduped.append(point)
        if len(deduped) < 2:
            route_summary: dict[str, Any] = {
                "status": "not_required",
                "provider": "none",
                "legs": [],
                "total_distance_meters": 0,
                "total_duration_seconds": 0,
                "total_duration_minutes": 0,
            }
            route_summary["schedule_report"] = self._schedule_report(items, {})
            return route_summary
        points = deduped
        # 走数据库缓存：同村同点位集只调用一次高德，多个算法复用同一结果，并可被村庄/社区页复用。
        from app.services.route_cache_service import plan_or_cache

        route_summary = await plan_or_cache(
            self.db,
            points=points,
            mode=request["transport"],
            city="",
            scope_type="village",
            scope_id=int(request["village_id"]),
            day=0,
        )
        # 把相邻路段耗时映射到「起点在 items 中的下标」，供排程按天正确累计。
        leg_minutes: dict[int, float] = {}
        for leg in route_summary.get("legs") or []:
            if leg.get("status") != "ok":
                continue
            from_index = leg.get("from_index")
            if isinstance(from_index, int) and 0 <= from_index < len(located):
                item_index = located[from_index][0]
                leg_minutes[item_index] = round((int(leg.get("duration_seconds") or 0)) / 60, 1)
        route_summary["schedule_report"] = self._schedule_report(items, leg_minutes)
        return route_summary

    def _schedule_report(self, items: list[dict[str, Any]], leg_minutes: dict[int, float]) -> dict[str, Any]:
        """按天叠加真实交通耗时与游玩时长，校验是否落在时间窗内。

        leg_minutes 以「起点在 items 中的下标」为键（无路线数据时为空 dict）。
        没有任何时间窗时返回 not_checked（而非 feasible=False），避免把「未配置时间窗」误判为排程失败。
        """
        events: list[dict[str, Any]] = []
        violations: list[dict[str, Any]] = []
        current_by_day: dict[int, int] = {}
        previous_index_by_day: dict[int, int] = {}
        has_window = False
        for index, item in enumerate(items):
            window = (item.get("meta_json") or {}).get("time_window")
            if not window:
                continue
            start_min = self._clock_minutes(window.get("start") or "")
            end_min = self._clock_minutes(window.get("end") or "")
            if start_min is None or end_min is None:
                continue
            has_window = True
            day = int(item.get("day") or 1)
            duration = int(item.get("duration_minutes") or 0)
            if end_min < start_min:
                end_min += 24 * 60
            previous_index = previous_index_by_day.get(day)
            travel_minutes = leg_minutes.get(previous_index, 0) if previous_index is not None else 0
            earliest_arrival = current_by_day.get(day, start_min) + int(round(travel_minutes))
            arrival = max(start_min, earliest_arrival)
            depart = arrival + duration
            event = {
                "resource_id": item.get("resource_id"),
                "place_name": item.get("place_name"),
                "day": day,
                "arrival": self._format_minutes(arrival),
                "depart": self._format_minutes(depart),
                "window_start": self._format_minutes(start_min),
                "window_end": self._format_minutes(end_min),
                "travel_minutes_from_previous": travel_minutes,
            }
            if depart > end_min:
                event["violation"] = "depart_after_window_end"
                violations.append({**event, "reason": "depart_after_window_end"})
            events.append(event)
            current_by_day[day] = depart
            previous_index_by_day[day] = index
        if not has_window:
            # 无任何可用时间窗：排程无从校验，明确标记为未检查，不参与硬约束判定。
            return {"feasible": "not_checked", "no_data": True, "events": [], "violations": []}
        return {
            "feasible": not violations,
            "events": events,
            "violations": violations,
        }

    # 偏好关键词的同义扩展：把用户口语化的偏好映射到资源标签/描述里的常见用词，
    # 避免「滨江」「慢节奏」这类词在非临江目的地永远匹配不到。
    INTEREST_SYNONYMS: dict[str, list[str]] = {
        "非遗": ["非遗", "传统", "古建", "手作", "文化", "雕刻", "民俗"],
        "滨江": ["滨江", "滨水", "临湖", "湖景", "水景", "江景", "水乡"],
        "美食": ["美食", "餐饮", "中餐", "本帮菜", "美食", "用餐", "咖啡", "茶"],
        "慢节奏": ["慢节奏", "慢游", "书店", "咖啡", "园林", "茶", "庭院"],
        "摄影": ["拍照", "摄影", "打卡", "出片"],
        "拍照": ["拍照", "摄影", "打卡", "出片", "打卡点"],
        "风景": ["风景", "湖景", "水景", "视野", "临湖", "庭院", "园林", "景观"],
        "休闲": ["休闲", "放松", "慢游", "咖啡", "茶", "书店", "庭院", "园林"],
        "历史": ["历史", "博物馆", "遗址", "考古", "文化"],
        "亲子": ["亲子", "家庭", "体验"],
        "住宿": ["住宿", "酒店", "民宿"],
    }

    def _interest_score(self, resource: Resource, interests: list[str]) -> float:
        haystack = f"{resource.name} {resource.description} {' '.join(resource.tags or [])}".lower()
        if not interests:
            return 0.5
        matched = 0
        for interest in interests:
            key = interest.strip().lower()
            terms = self.INTEREST_SYNONYMS.get(interest.strip(), [key])
            if any(term.lower() in haystack for term in terms):
                matched += 1
        return min(1.0, matched / max(1, len(interests)) + (0.2 if matched else 0))

    def _time_windows(self, resource: Resource) -> list[dict[str, str]]:
        periods = (resource.open_time_json or {}).get("periods") if resource.open_time_json else None
        if not periods:
            periods = self._parse_open_time(resource.open_time or "").get("periods") or []
        return [
            {"start": str(period.get("start") or ""), "end": str(period.get("end") or "")}
            for period in periods
            if period.get("start") and period.get("end")
        ]

    def _time_window_fits_duration(self, resource: Resource, duration_minutes: int) -> bool:
        return any(self._period_minutes(period.get("start", ""), period.get("end", "")) >= duration_minutes for period in self._time_windows(resource))

    def _slot_fits_duration(self, slot: ActivitySlot, duration_minutes: int) -> bool:
        minutes = self._period_minutes(slot.start_time, slot.end_time)
        return minutes <= 0 or minutes >= duration_minutes

    def _period_minutes(self, start: str, end: str) -> int:
        start_min = self._clock_minutes(start)
        end_min = self._clock_minutes(end)
        if start_min is None or end_min is None:
            return 0
        if end_min < start_min:
            end_min += 24 * 60
        return end_min - start_min

    def _clock_minutes(self, value: str) -> int | None:
        parts = str(value or "").split(":")
        if len(parts) < 2:
            return None
        try:
            hour = int(parts[0])
            minute = int(parts[1])
        except ValueError:
            return None
        if hour < 0 or hour > 23 or minute < 0 or minute > 59:
            return None
        return hour * 60 + minute

    def _format_minutes(self, value: int) -> str:
        value = value % (24 * 60)
        return f"{value // 60:02d}:{value % 60:02d}"

    def _time_window_meta(self, candidate: Candidate) -> dict[str, Any] | None:
        if candidate.slot:
            return {
                "source": "activity_slot",
                "date": candidate.slot.slot_date,
                "start": candidate.slot.start_time,
                "end": candidate.slot.end_time,
            }
        for period in self._time_windows(candidate.resource):
            if self._period_minutes(period["start"], period["end"]) >= candidate.resource.duration_minutes:
                return {"source": "open_time_json", **period}
        return None

    def _experiment_out(self, experiment: AlgorithmExperiment, include_runs: bool) -> dict[str, Any]:
        data = {
            "id": experiment.id,
            "name": experiment.name,
            "scenario_key": experiment.scenario_key,
            "dataset_version": experiment.dataset_version,
            "random_seed": experiment.random_seed,
            "config_json": experiment.config_json or {},
            "status": experiment.status,
            "created_by": experiment.created_by,
            "created_at": experiment.created_at,
        }
        if include_runs:
            runs = self.db.query(AlgorithmRun).filter(AlgorithmRun.experiment_id == experiment.id).order_by(AlgorithmRun.id.asc()).all()
            data["runs"] = [self._run_out(run) for run in runs]
        return data

    def _run_out(self, run: AlgorithmRun) -> dict[str, Any]:
        items = self.db.query(AlgorithmRunItem).filter(AlgorithmRunItem.run_id == run.id).order_by(AlgorithmRunItem.day.asc(), AlgorithmRunItem.order_no.asc()).all()
        return {
            "id": run.id,
            "algorithm_key": run.algorithm_key,
            "algorithm_name": run.algorithm_name,
            "algorithm_version": run.algorithm_version,
            "status": run.status,
            "metrics_json": run.metrics_json or {},
            "constraint_report_json": run.constraint_report_json or {},
            "route_summary_json": run.route_summary_json or {},
            "trace_json": run.trace_json or {},
            "result_json": run.result_json or {},
            "runtime_ms": run.runtime_ms,
            "error_message": run.error_message,
            "items": [
                {
                    "resource_id": item.resource_id,
                    "day": item.day,
                    "order_no": item.order_no,
                    "place_name": item.place_name,
                    "longitude": item.longitude,
                    "latitude": item.latitude,
                    "duration_minutes": item.duration_minutes,
                    "estimated_cost": item.estimated_cost,
                    "score": item.score,
                    "reason": item.reason,
                    "meta_json": item.meta_json or {},
                }
                for item in items
            ],
        }
