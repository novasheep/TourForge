"""根据 MySQL 中的村落与资源，生成面向 Dify 知识库的 Markdown 知识文档。

系统边界：MySQL 存界面展示数据；会话交互所需的文化知识以 Markdown 形式
同步到 Dify 知识库（dataset）。本模块只负责「生成 Markdown」。

用法:
  python database/tools/knowledge_md.py          # 打印所有村落 Markdown
  python database/tools/knowledge_md.py --write   # 写入 data/knowledge/*.md
"""
import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.core.database import SessionLocal  # noqa: E402
from app.models import Resource, Village  # noqa: E402

TYPE_LABEL = {
    "workshop": "手作体验",
    "culture": "文化讲解",
    "nature": "自然风光",
    "cafe": "乡村消费",
    "homestay": "住宿",
    "food": "乡村美食",
}


def region_display(v: Village) -> str:
    seen = []
    for p in (v.province, v.city, v.district, v.town):
        p = (p or "").strip()
        if p and p not in seen:
            seen.append(p)
    return " · ".join(seen)


def build_markdown(village: Village, resources: list[Resource]) -> str:
    lines = [f"# {village.name}", ""]
    lines.append(f"- 所在地：{region_display(village)}")
    lines.append(f"- 资料核验等级：{village.verification_level}")
    lines.append(f"- 更新时间：待人工核验补充")
    lines.append("")
    lines.append("## 村落简介")
    lines.append(village.description or "暂无简介。")
    lines.append("")
    if resources:
        lines.append("## 主要资源与体验")
        for r in resources:
            label = TYPE_LABEL.get(r.resource_type, "资源")
            lines.append(f"### {r.name}（{label}）")
            lines.append(r.description or "暂无介绍。")
            meta = []
            if r.tags:
                meta.append("标签：" + "、".join(r.tags))
            if r.duration_minutes:
                meta.append(f"建议时长：{r.duration_minutes} 分钟")
            if r.estimated_cost:
                meta.append(f"参考费用：{r.estimated_cost:.0f} 元")
            if r.verification_status:
                meta.append(f"核验状态：{r.verification_status}")
            if meta:
                lines.append("")
                lines.append("> " + "；".join(meta))
            lines.append("")
    lines.append("## 说明")
    lines.append("以上内容整理自公开文旅资料，具体开放时间、价格与预约情况请以官方最新信息为准。")
    return "\n".join(lines)


def all_documents():
    db = SessionLocal()
    try:
        if db.query(Village).count() == 0:
            db.close()
            sys.exit("村落表为空，请先运行 database/seed/real_villages_seed.py")
        for village in db.query(Village).order_by(Village.id.asc()).all():
            resources = db.query(Resource).filter(Resource.village_id == village.id, Resource.is_active == True).all()  # noqa: E712
            yield village, build_markdown(village, resources)
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--write", action="store_true", help="写入 data/knowledge/*.md")
    args = parser.parse_args()

    out_dir = ROOT / "data" / "knowledge"
    count = 0
    for village, md in all_documents():
        count += 1
        if args.write:
            out_dir.mkdir(parents=True, exist_ok=True)
            (out_dir / f"{village.id}-{village.name}.md").write_text(md, encoding="utf-8")
            print(f"写入 data/knowledge/{village.id}-{village.name}.md")
        else:
            print("=" * 60)
            print(md)
    if args.write:
        print(f"共生成 {count} 份村落知识文档。")


if __name__ == "__main__":
    main()
