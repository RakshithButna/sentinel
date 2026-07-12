"""Semantic search over the embeddings table using pgvector cosine distance."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Embedding
from app.services import embeddings


def semantic_search(db: Session, query: str, limit: int = 20, entity_type: str | None = None) -> list[dict]:
    vector = list(embeddings.embed_query(query))
    distance = Embedding.vector.cosine_distance(vector).label("distance")
    stmt = select(Embedding, distance).order_by(distance).limit(limit)
    if entity_type:
        stmt = stmt.where(Embedding.entity_type == entity_type)

    results = []
    for emb, dist in db.execute(stmt).all():
        results.append(
            {
                "entity_type": emb.entity_type,
                "entity_id": emb.entity_id,
                "repository_id": emb.repository_id,
                "content": emb.content[:400],
                "meta": emb.meta,
                "similarity": round(max(0.0, 1.0 - float(dist)) * 100, 1),
            }
        )
    return results
