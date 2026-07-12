"""Pydantic response/request models."""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class AnalyzeRequest(BaseModel):
    url: str


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    repo_full_name: str
    repository_id: int | None
    status: str
    stage: str | None
    stages: list | None
    progress: float
    error: str | None
    attempts: int


class RepositoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    owner: str
    name: str
    full_name: str
    url: str
    description: str | None
    primary_language: str | None
    languages: dict | None
    stars: int
    forks: int
    open_issues: int
    default_branch: str | None
    created_at_gh: datetime | None
    pushed_at_gh: datetime | None
    security_score: float
    contributors_count: int
    security_files: list | None
    ai_summary: dict | None
    analyzed_at: datetime


class CVEOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    identifier: str
    aliases: list | None
    summary: str | None
    details: str | None
    severity: str | None
    cvss_score: float | None
    published_at: datetime | None
    affected_versions: str | None
    fixed_version: str | None
    references: list | None
    cwe_ids: list | None
    source: str | None
    ai_analysis: dict | None
    affected_package: str | None = None


class DependencyOut(BaseModel):
    ecosystem: str
    name: str
    version: str | None
    manifest: str | None
    vulnerabilities: int = 0


class SearchRequest(BaseModel):
    query: str
    limit: int = 20
    entity_type: str | None = None


class SearchResult(BaseModel):
    entity_type: str
    entity_id: int
    repository_id: int | None
    content: str
    meta: dict | None
    similarity: float


class TimelineEvent(BaseModel):
    kind: str
    title: str
    date: datetime | None
    url: str | None = None
    severity: str | None = None


class GraphNode(BaseModel):
    id: str
    type: str
    label: str
    meta: dict | None = None


class GraphEdgeOut(BaseModel):
    id: str
    source: str
    target: str
    relation: str


class GraphOut(BaseModel):
    nodes: list[GraphNode]
    edges: list[GraphEdgeOut]
