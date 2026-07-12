"""Sentinel API — FastAPI application entrypoint."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import init_db
from app.routers import analyze, investigations, repository, search

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("sentinel")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    log.info("Sentinel API ready")
    yield


app = FastAPI(
    title="Sentinel — Security Memory API",
    description="The institutional memory for security teams. All data from real public APIs.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(analyze.router)
app.include_router(repository.router)
app.include_router(search.router)
app.include_router(investigations.router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "sentinel"}
