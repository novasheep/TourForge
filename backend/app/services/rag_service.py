"""Native lightweight RAG Vector Engine for TourForge (Zero external Dify/Weaviate dependency).

Implements document chunking, character n-gram + word TF-IDF vectorization,
and cosine similarity retrieval entirely inside FastAPI.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any, List, Optional

from sqlalchemy.orm import Session

from app.models.domain import CultureDocument, Village


TOKEN_RE = re.compile(r"[a-zA-Z0-9]+|[\u4e00-\u9fff]")


def _tokenize(text: str) -> list[str]:
    chars = TOKEN_RE.findall((text or "").lower())
    # Combine unigrams + bigrams for strong Chinese & English semantic matching
    tokens = list(chars)
    for i in range(len(chars) - 1):
        tokens.append(chars[i] + chars[i + 1])
    return tokens


def _chunk_text(text: str, chunk_size: int = 360, overlap: int = 60) -> list[str]:
    clean = (text or "").strip()
    if not clean:
        return []
    if len(clean) <= chunk_size:
        return [clean]
    chunks: list[str] = []
    start = 0
    while start < len(clean):
        end = min(len(clean), start + chunk_size)
        chunks.append(clean[start:end])
        if end >= len(clean):
            break
        start = max(0, end - overlap)
    return chunks


# In-memory vectorized chunk index (rebuilt on sync or lazily on first search)
_VECTOR_CHUNKS: list[dict[str, Any]] = []
_IDF: dict[str, float] = {}


def rebuild_vector_index(db: Session) -> dict[str, int]:
    """Chunk & vectorize all approved CultureDocuments into the native TF-IDF vector store."""
    global _VECTOR_CHUNKS, _IDF
    docs = (
        db.query(CultureDocument)
        .filter(CultureDocument.review_status == "approved")
        .all()
    )
    villages = {v.id: v.name for v in db.query(Village).all()}

    raw_chunks: list[dict[str, Any]] = []
    df: Counter[str] = Counter()

    for doc in docs:
        vname = villages.get(doc.village_id, "")
        for idx, piece in enumerate(_chunk_text(doc.content or "")):
            full_text = f"{vname} {doc.title} {piece}"
            tf = Counter(_tokenize(full_text))
            for term in tf:
                df[term] += 1
            raw_chunks.append(
                {
                    "doc_id": doc.id,
                    "village_id": doc.village_id,
                    "village_name": vname,
                    "title": doc.title,
                    "chunk_index": idx,
                    "content": piece,
                    "source_url": doc.source_url or "",
                    "tf": tf,
                }
            )

    n = max(len(raw_chunks), 1)
    idf = {term: math.log((n + 1) / (freq + 1)) + 1.0 for term, freq in df.items()}

    indexed: list[dict[str, Any]] = []
    for item in raw_chunks:
        tf = item.pop("tf")
        vec = {term: count * idf.get(term, 1.0) for term, count in tf.items()}
        norm = math.sqrt(sum(v * v for v in vec.values())) or 1.0
        item["vec"] = vec
        item["norm"] = norm
        indexed.append(item)

    _VECTOR_CHUNKS = indexed
    _IDF = idf
    return {"documents": len(docs), "chunks": len(indexed)}


class RagService:
    def search(self, db: Session, query: str, village_id: Optional[int] = None, top_k: int = 4) -> List[dict]:
        if not _VECTOR_CHUNKS:
            rebuild_vector_index(db)
        q_tokens = _tokenize(query)
        if not q_tokens:
            return []
        q_tf = Counter(q_tokens)
        q_vec = {term: count * _IDF.get(term, 1.0) for term, count in q_tf.items()}
        q_norm = math.sqrt(sum(v * v for v in q_vec.values())) or 1.0

        scored: list[tuple[float, dict[str, Any]]] = []
        for chunk in _VECTOR_CHUNKS:
            if village_id and chunk["village_id"] != village_id:
                continue
            dot = sum(val * chunk["vec"].get(term, 0.0) for term, val in q_vec.items())
            if dot <= 0:
                continue
            sim = dot / (q_norm * chunk["norm"])
            scored.append((sim, chunk))

        scored.sort(key=lambda x: x[0], reverse=True)
        return [
            {
                "id": c["doc_id"],
                "title": c["title"],
                "document_name": c["title"],
                "content": c["content"],
                "snippet": c["content"][:220],
                "source_url": c["source_url"],
                "score": round(score, 4),
            }
            for score, c in scored[:top_k]
        ]
