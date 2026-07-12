"""Central configuration, loaded from environment / .env."""
from __future__ import annotations

from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Database
    database_url: str = "postgresql+psycopg://sentinel:sentinel@localhost:5432/sentinel"

    # Redis / Celery
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"

    # Public data sources
    github_token: str | None = None
    nvd_api_key: str | None = None

    # AI
    ai_provider: str = "gemini"  # gemini | groq | ollama | none
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-1.5-flash"
    groq_api_key: str | None = None
    groq_model: str = "llama-3.3-70b-versatile"
    ollama_host: str = "http://host.docker.internal:11434"
    ollama_model: str = "llama3.1"

    # Embeddings
    embedding_model: str = "all-MiniLM-L6-v2"
    embedding_dim: int = 384

    # Seeding
    seed_repos: str = "tiangolo/fastapi,vercel/next.js,pallets/flask"
    seed_on_start: bool = True

    @field_validator("database_url")
    @classmethod
    def _normalize_db_url(cls, v: str) -> str:
        """Accept the plain URLs that hosts like Render/Heroku hand out
        (postgres:// or postgresql://) and force the psycopg 3 driver SQLAlchemy
        needs. Makes managed-database deployment work with zero manual editing."""
        if v.startswith("postgres://"):
            return "postgresql+psycopg://" + v[len("postgres://"):]
        if v.startswith("postgresql://") and "+psycopg" not in v:
            return "postgresql+psycopg://" + v[len("postgresql://"):]
        return v

    @property
    def seed_repo_list(self) -> list[str]:
        return [r.strip() for r in self.seed_repos.split(",") if r.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
