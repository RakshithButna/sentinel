"""First-run seed: analyze several famous open-source repositories with REAL
public APIs so the app is immediately explorable. No fabricated data.

Run standalone:  python -m app.seed
"""
from __future__ import annotations

import logging
import time

from sqlalchemy import select

from app.config import settings
from app.database import SessionLocal, engine, init_db
from app.models import AnalysisJob, Repository
from app.services.pipeline import run_analysis

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("sentinel.seed")


def _wait_for_db(retries: int = 30) -> None:
    from sqlalchemy import text

    for attempt in range(retries):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            return
        except Exception:
            log.info("waiting for database... (%s/%s)", attempt + 1, retries)
            time.sleep(2)
    raise RuntimeError("database never became available")


def main() -> None:
    if not settings.seed_on_start:
        log.info("SEED_ON_START disabled; nothing to do")
        return

    _wait_for_db()
    init_db()

    if not settings.github_token:
        log.warning("No GITHUB_TOKEN set — seeding will be slow due to the 60 req/hr limit.")

    db = SessionLocal()
    try:
        for full_name in settings.seed_repo_list:
            if db.scalar(select(Repository).where(Repository.full_name == full_name)):
                log.info("already analyzed: %s", full_name)
                continue
            log.info("seeding %s ...", full_name)
            job = AnalysisJob(repo_full_name=full_name, status="queued", stages=[])
            db.add(job)
            db.commit()
            try:
                run_analysis(db, job.id)
                log.info("seeded %s [ok]", full_name)
            except Exception:
                log.exception("seed failed for %s (continuing)", full_name)
    finally:
        db.close()


if __name__ == "__main__":
    main()
