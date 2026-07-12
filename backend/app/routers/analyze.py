"""Analyze + job status endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AnalysisJob
from app.schemas import AnalyzeRequest, JobOut
from app.services import github

router = APIRouter(prefix="/api", tags=["analyze"])


@router.post("/analyze", response_model=JobOut)
def analyze(req: AnalyzeRequest, db: Session = Depends(get_db)) -> AnalysisJob:
    try:
        owner, name = github.parse_repo_url(req.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    full_name = f"{owner}/{name}"

    job = AnalysisJob(repo_full_name=full_name, status="queued", stages=[])
    db.add(job)
    db.commit()
    db.refresh(job)

    # Enqueue on Celery; fall back to inline execution if the broker is down
    # (keeps local dev / demos working without a worker).
    try:
        from app.worker import analyze_repository_task

        analyze_repository_task.delay(job.id)
    except Exception:
        from app.services.pipeline import run_analysis

        try:
            run_analysis(db, job.id)
        except Exception:
            db.refresh(job)
    db.refresh(job)
    return job


@router.get("/jobs/{job_id}", response_model=JobOut)
def get_job(job_id: int, db: Session = Depends(get_db)) -> AnalysisJob:
    job = db.get(AnalysisJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@router.get("/jobs", response_model=list[JobOut])
def list_jobs(db: Session = Depends(get_db)) -> list[AnalysisJob]:
    return list(db.scalars(select(AnalysisJob).order_by(AnalysisJob.created_at.desc()).limit(50)))
