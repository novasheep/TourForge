from typing import Optional, Tuple

from sqlalchemy.orm import Session

from app.models import Resource, Village


class DestinationService:
    """解析用户请求中的目的地，避免把某个试点村落硬编码为所有请求的目的地。"""

    def __init__(self, db: Session):
        self.db = db

    def resolve_village(self, term: str) -> Optional[Village]:
        term = (term or "").strip()
        if not term:
            return None
        from app.services.travel_hospitality import destination_villages
        named = destination_villages(self.db, term)
        if len(named) == 1:
            return named[0]
        if len(named) > 1:
            return None

        # 1) 村名匹配（取前若干字，兼容“东勤村一日游”这类带后缀的输入）
        head = term[:12]
        village = self.db.query(Village).filter(Village.name.contains(head)).first()
        if village:
            return village

        # 2) 行政区划匹配（区县 → 城市 → 乡镇 → 省份）
        for column in (Village.district, Village.city, Village.town, Village.province):
            candidate = (
                self.db.query(Village)
                .filter(column != "", column.contains(term[:8]))
                .first()
            )
            if candidate:
                return candidate

        # 3) 资源地址反查所属村落
        resource = self.db.query(Resource).filter(Resource.address.contains(term[:8])).first()
        if resource:
            return self.db.get(Village, resource.village_id)
        return None

    def resolve(self, term: str) -> Tuple[Optional[Village], bool]:
        """返回 (匹配到的村落, 是否命中)。未命中时村落为 None，调用方不得用其它村落资源冒充。"""
        village = self.resolve_village(term)
        return village, village is not None

    def coverage(self) -> list[str]:
        return [v.name for v in self.db.query(Village).order_by(Village.id.asc()).all()]
