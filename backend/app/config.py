"""Central configuration, loaded from environment / .env."""
from __future__ import annotations

from functools import lru_cache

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

    @property
    def seed_repo_list(self) -> list[str]:
        return [r.strip() for r in self.seed_repos.split(",") if r.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
