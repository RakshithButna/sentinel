"""Semantic search + global stats."""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import CVE, Dependency, Repository
from app.schemas import SearchRequest, SearchResult
from app.services.search import semantic_search

router = APIRouter(prefix="/api", tags=["search"])


@router.post("/semantic-search", response_model=list[SearchResult])
def search(req: SearchRequest, db: Session = Depends(get_db)):
    return semantic_search(db, req.query, limit=req.limit, entity_type=req.entity_type)


@router.get("/stats")
def stats(db: Session = Depends(get_db)):
    total_repos = db.scalar(select(func.count(Repository.id))) or 0
    total_cves = db.scalar(select(func.count(CVE.id))) or 0
    total_deps = db.scalar(select(func.count(Dependency.id))) or 0
    by_severity = dict(
        db.execute(select(CVE.severity, func.count(CVE.id)).group_by(CVE.severity)).all()
    )
    return {
        "repositories": total_repos,
        "vulnerabilities": total_cves,
        "dependencies": total_deps,
        "by_severity": {k or "UNKNOWN": v for k, v in by_severity.items()},
    }
