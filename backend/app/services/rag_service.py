from typing import List, Tuple

from sqlalchemy.orm import Session

from app.models import CultureDocument


class RagService:
    def __init__(self, db: Session):
        self.db = db

    def retrieve(self, query: str, village_id: int = 0, limit: int = 4) -> List[CultureDocument]:
        from app.services.travel_evidence import eligible_documents
        docs = eligible_documents(self.db)
        query_builder = self.db.query(CultureDocument)
        if village_id:
            query_builder = query_builder.filter(CultureDocument.village_id == village_id)
        if village_id:
            docs = [d for d in docs if d.village_id == village_id]
        scored: List[Tuple[int, CultureDocument]] = []
        terms = [t for t in query.replace("，", " ").replace("。", " ").split() if t]
        for doc in docs:
            haystack = f"{doc.title} {doc.content}"
            score = sum(1 for term in terms if term in haystack)
            if "行程" in query and "行程" in haystack:
                score += 2
            scored.append((score, doc))
        scored.sort(key=lambda item: item[0], reverse=True)
        return [doc for score, doc in scored[:limit] if score > 0]

    def answer(self, question: str, village_id: int = 0) -> dict:
        docs = self.retrieve(question, village_id=village_id)
        evidence = "\n".join([f"- {doc.title}: {doc.content}" for doc in docs])
        answer = (
            "根据当前已审核的乡村知识库，可以这样回答：\n"
            f"{evidence}\n\n"
            "如果要用于正式游客讲解，仍建议补充村委、经营者或公开权威来源的最新核验。"
        )
        return {
            "answer": answer,
            "sources": [{"title": doc.title, "url": doc.source_url, "confidence": 0.82} for doc in docs],
        }

