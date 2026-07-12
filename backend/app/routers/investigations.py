"""AI Security Investigation Platform endpoints (Features 1-5, 7, 9).

All additive. Existing routers/endpoints are untouched.
"""
from __future__ import annotations

import threading
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import SessionLocal, get_db
from app.models import (
    ChatHistory,
    EngineeringMemory,
    Investigation,
    Repository,
)
from app.services import ai, compare as compare_svc, playbooks as playbooks_svc, simulator
from app.services.context import build_repo_context
from app.services.priority import compute_priorities

router = APIRouter(prefix="/api", tags=["investigation"])


# ── request models ──────────────────────────────────────────────────────
class StartInvestigation(BaseModel):
    title: str | None = None


class ChatRequest(BaseModel):
    message: str
    session_id: str | None = None


class SimulateRequest(BaseModel):
    package: str
    current_version: str | None = None
    target_version: str


class CompareRequest(BaseModel):
    url_a: str
    url_b: str


# ── serialisers ───────────────────────────────────────────────────────────
def _investigation_dict(inv: Investigation, include_steps: bool = True) -> dict:
    d = {
        "id": inv.id,
        "repository_id": inv.repository_id,
        "title": inv.title,
        "status": inv.status,
        "stage": inv.stage,
        "progress": inv.progress,
        "pinned": inv.pinned,
        "error": inv.error,
        "created_at": inv.created_at,
        "has_memory": inv.memory is not None,
    }
    if include_steps:
        d["steps"] = [
            {"order": s.order, "name": s.name, "status": s.status, "detail": s.detail}
            for s in inv.steps
        ]
    return d


# ── investigation lifecycle (Features 1 & 2) ───────────────────────────────
def _run_investigation_bg(investigation_id: int) -> None:
    """Threaded fallback runner with its own DB session (used if Celery is down)."""
    from app.services.investigation import run_investigation

    db = SessionLocal()
    try:
        run_investigation(db, investigation_id)
    finally:
        db.close()


@router.post("/repository/{repo_id}/investigations")
def start_investigation(repo_id: int, body: StartInvestigation, db: Session = Depends(get_db)):
    repo = db.get(Repository, repo_id)
    if not repo:
        raise HTTPException(404, "Repository not found")

    inv = Investigation(
        repository_id=repo_id,
        title=body.title or f"Investigation of {repo.full_name}",
        status="queued",
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)

    # Investigations are lightweight (they read already-collected data plus one AI
    # call), so we run them in a background thread rather than the heavy analysis
    # Celery queue. This keeps step-streaming responsive and fully decoupled.
    threading.Thread(target=_run_investigation_bg, args=(inv.id,), daemon=True).start()

    return _investigation_dict(inv)


@router.get("/investigations/{inv_id}")
def get_investigation(inv_id: int, db: Session = Depends(get_db)):
    inv = db.get(Investigation, inv_id)
    if not inv:
        raise HTTPException(404, "Investigation not found")
    data = _investigation_dict(inv)
    if inv.memory:
        data["memory"] = {
            "id": inv.memory.id,
            "title": inv.memory.title,
            "sections": inv.memory.sections,
            "confidence": inv.memory.confidence,
            "provider": inv.memory.provider,
            "pinned": inv.memory.pinned,
        }
    return data


@router.get("/repository/{repo_id}/investigations")
def list_investigations(repo_id: int, db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Investigation)
        .where(Investigation.repository_id == repo_id)
        .order_by(Investigation.created_at.desc())
    )
    return [_investigation_dict(i, include_steps=False) for i in rows]


@router.post("/investigations/{inv_id}/pin")
def pin_investigation(inv_id: int, db: Session = Depends(get_db)):
    inv = db.get(Investigation, inv_id)
    if not inv:
        raise HTTPException(404, "Investigation not found")
    inv.pinned = not inv.pinned
    if inv.memory:
        inv.memory.pinned = inv.pinned
    db.commit()
    return {"id": inv.id, "pinned": inv.pinned}


# ── engineering memory library ──────────────────────────────────────────────
@router.get("/repository/{repo_id}/memories")
def list_memories(repo_id: int, db: Session = Depends(get_db)):
    rows = db.scalars(
        select(EngineeringMemory)
        .where(EngineeringMemory.repository_id == repo_id)
        .order_by(EngineeringMemory.created_at.desc())
    )
    return [
        {
            "id": m.id,
            "investigation_id": m.investigation_id,
            "title": m.title,
            "confidence": m.confidence,
            "pinned": m.pinned,
            "created_at": m.created_at,
        }
        for m in rows
    ]


# ── priority scoring (Feature 5) ────────────────────────────────────────────
@router.get("/repository/{repo_id}/priorities")
def priorities(repo_id: int, db: Session = Depends(get_db)):
    if not db.get(Repository, repo_id):
        raise HTTPException(404, "Repository not found")
    return compute_priorities(db, repo_id, persist=True)


# ── playbooks (Feature 3) ───────────────────────────────────────────────────
@router.post("/repository/{repo_id}/playbooks")
def make_playbooks(repo_id: int, db: Session = Depends(get_db)):
    if not db.get(Repository, repo_id):
        raise HTTPException(404, "Repository not found")
    return playbooks_svc.generate_playbooks(db, repo_id)


@router.get("/repository/{repo_id}/playbooks")
def get_playbooks(repo_id: int, db: Session = Depends(get_db)):
    return playbooks_svc.list_playbooks(db, repo_id)


# ── risk simulator (Feature 4) ──────────────────────────────────────────────
@router.post("/repository/{repo_id}/simulate")
def simulate_upgrade(repo_id: int, body: SimulateRequest, db: Session = Depends(get_db)):
    if not db.get(Repository, repo_id):
        raise HTTPException(404, "Repository not found")
    from app.models import SimulationResult

    result = simulator.simulate(db, repo_id, body.package, body.current_version, body.target_version)
    db.add(
        SimulationResult(
            repository_id=repo_id,
            package=body.package,
            ecosystem=result.get("ecosystem"),
            current_version=body.current_version,
            target_version=body.target_version,
            result=result,
        )
    )
    db.commit()
    return result


# ── AI chat (Feature 7) ─────────────────────────────────────────────────────
@router.post("/repository/{repo_id}/chat")
def chat(repo_id: int, body: ChatRequest, db: Session = Depends(get_db)):
    if not db.get(Repository, repo_id):
        raise HTTPException(404, "Repository not found")
    session_id = body.session_id or uuid.uuid4().hex[:12]

    history = [
        {"role": h.role, "content": h.content}
        for h in db.scalars(
            select(ChatHistory)
            .where(ChatHistory.repository_id == repo_id, ChatHistory.session_id == session_id)
            .order_by(ChatHistory.created_at)
        )
    ]

    ctx = build_repo_context(db, repo_id)
    result = ai.answer(body.message, ctx, history=history)

    db.add(ChatHistory(repository_id=repo_id, session_id=session_id, role="user", content=body.message))
    db.add(
        ChatHistory(
            repository_id=repo_id,
            session_id=session_id,
            role="assistant",
            content=result["answer"],
            meta={"provider": result.get("provider")},
        )
    )
    db.commit()
    return {"session_id": session_id, **result}


@router.get("/repository/{repo_id}/chat/{session_id}")
def chat_history(repo_id: int, session_id: str, db: Session = Depends(get_db)):
    rows = db.scalars(
        select(ChatHistory)
        .where(ChatHistory.repository_id == repo_id, ChatHistory.session_id == session_id)
        .order_by(ChatHistory.created_at)
    )
    return [{"role": r.role, "content": r.content, "created_at": r.created_at} for r in rows]


# ── repository comparison (Feature 9) ───────────────────────────────────────
@router.post("/compare")
def compare_repositories(body: CompareRequest, db: Session = Depends(get_db)):
    try:
        return compare_svc.compare(db, body.url_a, body.url_b)
    except compare_svc.NotAnalyzed as exc:
        raise HTTPException(
            409,
            detail=f"{exc.full_name} has not been analyzed yet. Analyze it first, then compare.",
        )
    except ValueError as exc:
        raise HTTPException(400, detail=str(exc))
