"""Repository, vulnerabilities, dependencies, issues, PRs, timeline, graph, summary."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    CVE,
    AnalysisJob,
    Commit,
    Dependency,
    GraphEdge,
    Issue,
    Package,
    PullRequest,
    Repository,
)
from app.schemas import (
    CVEOut,
    DependencyOut,
    GraphEdgeOut,
    GraphNode,
    GraphOut,
    RepositoryOut,
    TimelineEvent,
)

router = APIRouter(prefix="/api", tags=["repository"])


@router.get("/repositories", response_model=list[RepositoryOut])
def list_repositories(db: Session = Depends(get_db)) -> list[Repository]:
    return list(db.scalars(select(Repository).order_by(Repository.analyzed_at.desc())))


@router.get("/repository/{repo_id}", response_model=RepositoryOut)
def get_repository(repo_id: int, db: Session = Depends(get_db)) -> Repository:
    repo = db.get(Repository, repo_id)
    if not repo:
        raise HTTPException(404, "Repository not found")
    return repo


@router.delete("/repository/{repo_id}")
def delete_repository(repo_id: int, db: Session = Depends(get_db)):
    """Remove a repository and everything derived from it.

    Child rows (commits, issues, PRs, dependencies, embeddings, graph edges,
    investigations, engineering memories, playbooks, priorities, chat) are removed
    by the ON DELETE CASCADE foreign keys. Shared reference data (CVEs, packages,
    CWEs) is intentionally kept — it may belong to other repositories.
    """
    repo = db.get(Repository, repo_id)
    if not repo:
        raise HTTPException(404, "Repository not found")
    full_name = repo.full_name
    db.delete(repo)
    db.commit()
    return {"deleted": repo_id, "full_name": full_name}


def _repo_cves(db: Session, repo_id: int) -> list[CVE]:
    package_ids = db.scalars(
        select(Dependency.package_id).where(Dependency.repository_id == repo_id)
    ).all()
    if not package_ids:
        return []
    return list(
        db.scalars(
            select(CVE).where(CVE.package_id.in_(package_ids)).order_by(CVE.cvss_score.desc().nullslast())
        )
    )


@router.get("/repository/{repo_id}/vulnerabilities", response_model=list[CVEOut])
def vulnerabilities(repo_id: int, db: Session = Depends(get_db)) -> list[CVE]:
    return _repo_cves(db, repo_id)


@router.get("/repository/{repo_id}/dependencies", response_model=list[DependencyOut])
def dependencies(repo_id: int, db: Session = Depends(get_db)) -> list[DependencyOut]:
    rows = db.execute(
        select(Dependency, Package)
        .join(Package, Dependency.package_id == Package.id)
        .where(Dependency.repository_id == repo_id)
    ).all()
    vuln_counts = dict(
        db.execute(
            select(CVE.package_id, func.count(CVE.id)).group_by(CVE.package_id)
        ).all()
    )
    out = []
    for dep, pkg in rows:
        out.append(
            DependencyOut(
                ecosystem=pkg.ecosystem,
                name=pkg.name,
                version=dep.version,
                manifest=dep.manifest,
                vulnerabilities=vuln_counts.get(pkg.id, 0),
            )
        )
    return sorted(out, key=lambda d: d.vulnerabilities, reverse=True)


@router.get("/repository/{repo_id}/issues")
def issues(repo_id: int, db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Issue).where(Issue.repository_id == repo_id).order_by(Issue.created_at_gh.desc().nullslast())
    )
    return [
        {
            "number": i.number, "title": i.title, "state": i.state, "labels": i.labels,
            "author": i.author, "url": i.url, "created_at": i.created_at_gh,
            "is_security_related": i.is_security_related,
        }
        for i in rows
    ]


@router.get("/repository/{repo_id}/prs")
def pull_requests(repo_id: int, db: Session = Depends(get_db)):
    rows = db.scalars(
        select(PullRequest).where(PullRequest.repository_id == repo_id).order_by(PullRequest.created_at_gh.desc().nullslast())
    )
    return [
        {
            "number": p.number, "title": p.title, "state": p.state, "merged": p.merged,
            "author": p.author, "url": p.url, "created_at": p.created_at_gh,
            "is_security_related": p.is_security_related,
        }
        for p in rows
    ]


@router.get("/repository/{repo_id}/summary")
def summary(repo_id: int, db: Session = Depends(get_db)):
    repo = db.get(Repository, repo_id)
    if not repo:
        raise HTTPException(404, "Repository not found")
    return {"repository": repo.full_name, "score": repo.security_score, "summary": repo.ai_summary}


@router.get("/repository/{repo_id}/timeline", response_model=list[TimelineEvent])
def timeline(repo_id: int, db: Session = Depends(get_db)) -> list[TimelineEvent]:
    repo = db.get(Repository, repo_id)
    if not repo:
        raise HTTPException(404, "Repository not found")
    events: list[TimelineEvent] = []
    if repo.created_at_gh:
        events.append(TimelineEvent(kind="repo_created", title=f"Repository {repo.full_name} created", date=repo.created_at_gh, url=repo.url))
    for c in db.scalars(select(Commit).where(Commit.repository_id == repo_id, Commit.is_security_related.is_(True))):
        events.append(TimelineEvent(kind="commit", title=(c.message or "").splitlines()[0][:120], date=c.authored_at, url=c.url))
    for cve in _repo_cves(db, repo_id):
        events.append(TimelineEvent(kind="vulnerability", title=f"{cve.identifier}: {(cve.summary or '')[:100]}", date=cve.published_at, severity=cve.severity, url=(cve.references or [None])[0]))
    for i in db.scalars(select(Issue).where(Issue.repository_id == repo_id, Issue.is_security_related.is_(True))):
        events.append(TimelineEvent(kind="issue", title=f"#{i.number} {i.title}", date=i.created_at_gh, url=i.url))
    for p in db.scalars(select(PullRequest).where(PullRequest.repository_id == repo_id, PullRequest.is_security_related.is_(True))):
        events.append(TimelineEvent(kind="pr_merged" if p.merged else "pr", title=f"#{p.number} {p.title}", date=p.merged_at_gh or p.created_at_gh, url=p.url))
    return sorted(events, key=lambda e: (e.date is None, e.date or 0))


@router.get("/repository/{repo_id}/knowledge-graph", response_model=GraphOut)
def knowledge_graph(repo_id: int, db: Session = Depends(get_db)) -> GraphOut:
    repo = db.get(Repository, repo_id)
    if not repo:
        raise HTTPException(404, "Repository not found")
    edges = list(db.scalars(select(GraphEdge).where(GraphEdge.repository_id == repo_id)))

    nodes: dict[str, GraphNode] = {}

    def node(ntype: str, nid: str, label: str, meta: dict | None = None):
        key = f"{ntype}:{nid}"
        if key not in nodes:
            nodes[key] = GraphNode(id=key, type=ntype, label=label, meta=meta or {})
        return key

    node("repository", str(repo.id), repo.full_name, {"score": repo.security_score})
    out_edges: list[GraphEdgeOut] = []
    for e in edges:
        s = node(e.source_type, e.source_id, e.source_id if e.source_type != "repository" else repo.full_name, e.meta)
        t = node(e.target_type, e.target_id, e.target_id, e.meta)
        out_edges.append(GraphEdgeOut(id=f"e{e.id}", source=s, target=t, relation=e.relation))

    return GraphOut(nodes=list(nodes.values()), edges=out_edges)


@router.get("/vulnerability/{cve_id}", response_model=CVEOut)
def vulnerability(cve_id: int, db: Session = Depends(get_db)) -> CVE:
    cve = db.get(CVE, cve_id)
    if not cve:
        raise HTTPException(404, "Vulnerability not found")
    return cve
