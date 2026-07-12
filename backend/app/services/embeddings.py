"""Sentence-transformers embeddings, lazily loaded and cached."""
from __future__ import annotations

import threading
from functools import lru_cache

from app.config import settings

_model = None
_lock = threading.Lock()


def _get_model():
    global _model
    if _model is None:
        with _lock:
            if _model is None:
                from sentence_transformers import SentenceTransformer

                _model = SentenceTransformer(settings.embedding_model)
    return _model


def embed(text: str) -> list[float]:
    text = (text or "").strip() or "empty"
    vec = _get_model().encode(text, normalize_embeddings=True)
    return vec.tolist()


def embed_many(texts: list[str]) -> list[list[float]]:
    if not texts:
        return []
    clean = [(t or "").strip() or "empty" for t in texts]
    vecs = _get_model().encode(clean, normalize_embeddings=True, batch_size=32)
    return [v.tolist() for v in vecs]


@lru_cache(maxsize=512)
def embed_query(query: str) -> tuple[float, ...]:
    return tuple(embed(query))
