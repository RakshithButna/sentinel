---
title: Sentinel API
emoji: 🛡️
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

# Sentinel API (backend)

FastAPI + Celery backend for Sentinel. Deployed as a Docker Space: `start.sh`
runs a local Redis broker, the Celery worker, and the API together in this one
container — so no external Redis is needed.

Required Space secrets (Settings → Variables and secrets):

- `DATABASE_URL` — Neon Postgres (pgvector) connection string
- `AI_PROVIDER=groq`, `GROQ_API_KEY`, `GROQ_MODEL=llama-3.3-70b-versatile`
- `GITHUB_TOKEN` — scopeless GitHub token (a fresh one — rotate the old leaked one)
- `SEED_ON_START=false`

Redis runs locally in the container, so leave `REDIS_URL` / `CELERY_*` unset
(the app defaults to `redis://localhost:6379`).
