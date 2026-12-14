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


def _chunk_text(
    text: str,
    chunk_size: int = 360,
    overlap: int = 60,
    strategy: str = "smart",
    separator: str = "\n\n",
) -> list[str]:
    clean = (text or "").strip()
    if not clean:
        return []
    if strategy == "heading":
        sections = re.split(r"(?m)^(?=#{1,4}\s+)", clean)
        chunks: list[str] = []
        for sec in sections:
            s = sec.strip()
            if not s:
                continue
            if len(s) <= chunk_size:
                chunks.append(s)
            else:
                chunks.extend(_chunk_text(s, chunk_size=chunk_size, overlap=overlap, strategy="smart"))
        return chunks
    if strategy == "custom" and separator:
        sep = separator.replace("\\n", "\n")
        parts = [p.strip() for p in clean.split(sep) if p.strip()]
        chunks = []
        for p in parts:
            if len(p) <= chunk_size:
                chunks.append(p)
            else:
                chunks.extend(_chunk_text(p, chunk_size=chunk_size, overlap=overlap, strategy="smart"))
        return chunks
    # Default smart chunking (paragraph/sentence-aware)
    if len(clean) <= chunk_size:
        return [clean]
    chunks = []
    start = 0
    while start < len(clean):
        end = min(len(clean), start + chunk_size)
        if end < len(clean):
            for sep_ch in ("\n\n", "\n", "。", "！", "？", ". "):
                pos = clean.rfind(sep_ch, start + chunk_size // 2, end)
                if pos > start:
                    end = pos + len(sep_ch)
                    break
        chunks.append(clean[start:end].strip())
        if end >= len(clean):
            break
        start = max(start + 1, end - overlap)
    return [c for c in chunks if c]


# In-memory vectorized chunk index & active strategy config
_VECTOR_CHUNKS: list[dict[str, Any]] = []
_IDF: dict[str, float] = {}
_CHUNK_CONFIG: dict[str, Any] = {"strategy": "smart", "chunk_size": 360, "overlap": 60, "separator": "\\n\\n"}


def get_chunk_config() -> dict[str, Any]:
    return dict(_CHUNK_CONFIG)


def get_document_chunks(db: Session, doc_id: int) -> list[dict[str, Any]]:
    if not _VECTOR_CHUNKS:
        rebuild_vector_index(db)
    return [
        {
            "chunk_index": c["chunk_index"],
            "length": len(c["content"]),
            "content": c["content"],
        }
        for c in _VECTOR_CHUNKS
        if c["doc_id"] == doc_id
    ]


def rebuild_vector_index(
    db: Session,
    *,
    strategy: str | None = None,
    chunk_size: int | None = None,
    overlap: int | None = None,
    separator: str | None = None,
) -> dict[str, Any]:
    """Chunk & vectorize all approved CultureDocuments into the native TF-IDF vector store."""
    global _VECTOR_CHUNKS, _IDF
    if strategy:
        _CHUNK_CONFIG["strategy"] = strategy
    if chunk_size:
        _CHUNK_CONFIG["chunk_size"] = max(100, min(2000, int(chunk_size)))
    if overlap is not None:
        _CHUNK_CONFIG["overlap"] = max(0, min(_CHUNK_CONFIG["chunk_size"] // 2, int(overlap)))
    if separator is not None:
        _CHUNK_CONFIG["separator"] = separator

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
        pieces = _chunk_text(
            doc.content or "",
            chunk_size=_CHUNK_CONFIG["chunk_size"],
            overlap=_CHUNK_CONFIG["overlap"],
            strategy=_CHUNK_CONFIG["strategy"],
            separator=_CHUNK_CONFIG["separator"],
        )
        for idx, piece in enumerate(pieces):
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
    def __init__(self, db: Optional[Session] = None):
        self.db = db

    def search(self, db_or_query: Any, query: Optional[str] = None, village_id: Optional[int] = None, top_k: int = 4) -> List[dict]:
        if isinstance(db_or_query, str):
            db = self.db
            q_str = db_or_query
        else:
            db = db_or_query
            q_str = query or ""
        if db is None:
            return []
        if not _VECTOR_CHUNKS:
            rebuild_vector_index(db)
        q_tokens = _tokenize(q_str)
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
