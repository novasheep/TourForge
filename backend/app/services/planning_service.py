from datetime import datetime, timedelta
from typing import Dict, List

from sqlalchemy.orm import Session

from app.models import ActivityAvailability, Itinerary, ItineraryItem, Resource
from app.schemas.common import ItineraryGenerateRequest


class PlanningService:
    def __init__(self, db: Session):
        self.db = db

    def generate(self, request: ItineraryGenerateRequest) -> Itinerary:
        resources = (
            self.db.query(Resource)
            .filter(Resource.village_id == request.village_id, Resource.is_active == True)  # noqa: E712
            .all()
        )
        availability_map = {
            item.resource_id: item
            for item in self.db.query(ActivityAvailability).filter(
                ActivityAvailability.resource_id.in_([resource.id for resource in resources] or [0])
            )
        }
        selected = self._select_resources(resources, request, availability_map)
        itinerary = Itinerary(
            session_id=request.session_id,
            village_id=request.village_id,
            title=f"{request.destination or '乡村'} {request.days} 日智能文化体验行程",
            request_json=request.model_dump(),
            total_cost=sum(item.estimated_cost for item in selected) * request.people,
            total_minutes=sum(item.duration_minutes for item in selected),
            score_json={
                "strategy": "rules_greedy_v1",
                "hard_constraints": ["budget", "open_status", "verification_status"],
                "budget_ok": sum(item.estimated_cost for item in selected) * request.people <= request.budget,
                "resource_count": len(selected),
            },
        )
        self.db.add(itinerary)
        self.db.flush()

        start = datetime.strptime("09:30", "%H:%M")
        for index, resource in enumerate(selected, start=1):
            arrival = start + timedelta(minutes=sum(r.duration_minutes + 20 for r in selected[: index - 1]))
            self.db.add(
                ItineraryItem(
                    itinerary_id=itinerary.id,
                    resource_id=resource.id,
                    day=1,
                    order_no=index,
                    place_name=resource.name,
                    longitude=resource.longitude or 0,
                    latitude=resource.latitude or 0,
                    arrival_time=arrival.strftime("%H:%M"),
                    duration_minutes=resource.duration_minutes,
                    estimated_cost=resource.estimated_cost * request.people,
                    reservation_status="requires_confirmation" if resource.resource_type in ["workshop", "homestay"] else "not_required",
                    verification_status=resource.verification_status,
                    reason=self._reason(resource, request.interests),
                    meta_json={
                        "tags": resource.tags or [],
                        "resource_type": resource.resource_type,
                        "availability_status": availability_map.get(resource.id).status if availability_map.get(resource.id) else "unknown",
                        "availability_note": availability_map.get(resource.id).note if availability_map.get(resource.id) else "",
                    },
                )
            )
        self.db.commit()
        self.db.refresh(itinerary)
        return itinerary

    def _select_resources(self, resources: List[Resource], request: ItineraryGenerateRequest, availability_map: dict) -> List[Resource]:
        def score(resource: Resource) -> float:
            tags = resource.tags or []
            interest_score = sum(1 for interest in request.interests if any(interest in tag or tag in interest for tag in tags))
            return interest_score * 2 + resource.culture_score + resource.local_benefit_score - resource.estimated_cost / 300

        affordable: List[Resource] = []
        running_cost = 0.0
        for resource in sorted(resources, key=score, reverse=True):
            # Meals and hotels are scheduled against arrival/departure and night
            # count by the guide, never greedily selected as 09:30 attractions.
            if resource.resource_type in {"food", "cafe", "homestay", "hotel"}:
                continue
            availability = availability_map.get(resource.id)
            if availability and availability.status in {"closed", "paused", "full"}:
                continue
            if availability and availability.capacity > 0 and availability.remaining < request.people:
                continue
            next_cost = running_cost + resource.estimated_cost * request.people
            if next_cost <= request.budget and resource.verification_status != "rejected":
                affordable.append(resource)
                running_cost = next_cost
            if len(affordable) >= 5:
                break
        # Empty means no resource passed the hard constraints. Returning an
        # unfiltered fallback here can reintroduce closed or over-budget items.
        return affordable

    def _reason(self, resource: Resource, interests: List[str]) -> str:
        matched = [interest for interest in interests if any(interest in tag or tag in interest for tag in (resource.tags or []))]
        if matched:
            return f"匹配你的{', '.join(matched)}偏好，可纳入本次乡村游览、体验与本地消费安排。"
        return "作为该村落已收录的候选点位，可丰富行程的文化或本地体验覆盖。"

    def apply_guide_stops(self, itinerary: Itinerary, stops: list[dict], destination: str):
        """Persist the generated draft (including meals), without confirming it."""
        if itinerary.status != "draft" or not stops:
            return
        from app.services.guide_stops import coerce_include_in_route, normalize_stop_type
        from app.services.travel_hospitality import matched_resource
        for item in list(itinerary.items):
            self.db.delete(item)
        self.db.flush()
        total_minutes = 0
        for order, stop in enumerate(stops, 1):
            name = str(stop.get("place_name") or "").strip()
            if not name:
                continue
            resource = matched_resource(self.db, name, destination)
            point_type = normalize_stop_type(str(stop.get("point_type") or ""), name)
            duration = resource.duration_minutes if resource else 60
            self.db.add(ItineraryItem(itinerary_id=itinerary.id, resource_id=resource.id if resource else None,
                day=max(1, int(stop.get("day") or 1)), order_no=order, place_name=name,
                arrival_time=str(stop.get("arrival_time") or ""), duration_minutes=duration,
                longitude=(resource.longitude or 0) if resource else 0,
                latitude=(resource.latitude or 0) if resource else 0,
                estimated_cost=0, reservation_status="requires_confirmation" if point_type in {"餐厅", "住宿"} else "not_required",
                verification_status=resource.verification_status if resource and resource.longitude and resource.latitude else "pending",
                reason=str(stop.get("reason") or ""), meta_json={
                    "point_type": point_type, "include_in_route": coerce_include_in_route(stop.get("include_in_route"), point_type),
                    "province": stop.get("province", ""), "city": stop.get("city", ""), "district": stop.get("district", ""),
                    "price_status": "unknown", "source": "generated_guide_draft",
                }))
            total_minutes += duration
        itinerary.total_cost, itinerary.total_minutes = 0, total_minutes
        itinerary.score_json = {**(itinerary.score_json or {}), "strategy": "guide_structured_draft_v1", "price_status": "unknown"}
        self.db.flush()
        self.db.expire(itinerary, ["items"])

