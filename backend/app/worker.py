"""Celery app + tasks. Also usable synchronously (eager) for local dev."""
from __future__ import annotations

import logging

from celery import Celery

from app.config import settings
from app.database import SessionLocal, init_db

log = logging.getLogger("sentinel.worker")

celery_app = Celery(
    "sentinel",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
)
celery_app.conf.update(
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_default_retry_delay=30,
)


@celery_app.task(bind=True, max_retries=3)
def analyze_repository_task(self, job_id: int) -> dict:
    from app.services.github import GitHubError
    from app.services.pipeline import run_analysis

    db = SessionLocal()
    try:
        run_analysis(db, job_id)
        return {"job_id": job_id, "status": "done"}
    except GitHubError:
        # Clear, non-transient user error (404, private repo, rate limit already
        # exhausted after internal retries) — don't retry, the message is final.
        log.warning("job %s failed with a GitHub error (no retry)", job_id)
        return {"job_id": job_id, "status": "failed"}
    except Exception as exc:  # unexpected/transient — retry with backoff
        log.exception("job %s failed, retrying", job_id)
        raise self.retry(exc=exc, countdown=30 * (self.request.retries + 1))
    finally:
        db.close()


@celery_app.task(bind=True, max_retries=1)
def investigate_task(self, investigation_id: int) -> dict:
    from app.services.investigation import run_investigation

    db = SessionLocal()
    try:
        run_investigation(db, investigation_id)
        return {"investigation_id": investigation_id, "status": "done"}
    except Exception as exc:  # noqa: BLE001
        log.exception("investigation %s failed", investigation_id)
        raise self.retry(exc=exc, countdown=15)
    finally:
        db.close()


@celery_app.task
def seed_task() -> dict:
    """Analyze the configured famous repositories using real public APIs."""
    from sqlalchemy import select

    from app.models import AnalysisJob, Repository
    from app.services.pipeline import run_analysis

    if not settings.seed_on_start:
        return {"seeded": 0, "skipped": "SEED_ON_START disabled"}

    db = SessionLocal()
    seeded = 0
    try:
        for full_name in settings.seed_repo_list:
            exists = db.scalar(select(Repository).where(Repository.full_name == full_name))
            if exists:
                continue
            job = AnalysisJob(repo_full_name=full_name, status="queued", stages=[])
            db.add(job)
            db.commit()
            try:
                run_analysis(db, job.id)
                seeded += 1
            except Exception:
                log.exception("seed failed for %s", full_name)
        return {"seeded": seeded}
    finally:
        db.close()


@celery_app.on_after_configure.connect
def _bootstrap(sender, **_):  # pragma: no cover
    init_db()
