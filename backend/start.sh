#!/usr/bin/env bash
# Run the whole backend in ONE container (Hugging Face Spaces / any single-container
# host runs one container per service): a local Redis broker, the Celery worker,
# and the API. Redis + worker run in the background; the API runs in the
# foreground so the container stays alive on it.
set -e

# Local Redis broker/result backend. The app's config defaults to
# redis://localhost:6379, so no REDIS_* env vars are needed on the host.
redis-server --daemonize yes --save "" --appendonly no

# Background: Celery worker (repo analysis + investigations).
celery -A app.worker.celery_app worker --loglevel=info &

# Foreground: FastAPI. HF Spaces injects PORT=7860; Render/local fall back below.
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-7860}"
