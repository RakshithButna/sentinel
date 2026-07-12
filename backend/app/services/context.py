"""Shared repository-context builder.

Centralises reading a repository's already-collected data out of the database so
every AI feature (investigation, chat, playbooks, simulation, comparison) works
from the same real, grounded facts. Nothing here calls external APIs or fabricates
data — it only reads what the analysis pipeline already stored.
"""
from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    CVE,
    Commit,
    Dependency,
    Issue,
    Package,
    PullRequest,
    Repository,
)


def repo_cves(db: Session, repo_id: int) -> list[CVE]:
    package_ids = db.scalars(
        select(Dependency.package_id).where(Dependency.repository_id == repo_id)
    ).all()
    if not package_ids:
        return []
    return list(
        db.scalars(
            select(CVE)
            .where(CVE.package_id.in_(package_ids))
            .order_by(CVE.cvss_score.desc().nullslast())
        )
    )


def dependency_rows(db: Session, repo_id: int) -> list[tuple[Dependency, Package]]:
    return list(
        db.execute(
            select(Dependency, Package)
            .join(Package, Dependency.package_id == Package.id)
            .where(Dependency.repository_id == repo_id)
        ).all()
    )


def build_repo_context(db: Session, repo_id: int, *, max_cves: int = 60, max_deps: int = 120) -> dict:
    """A compact JSON-serialisable snapshot of everything known about a repo."""
    repo = db.get(Repository, repo_id)
    if not repo:
        raise ValueError(f"Repository {repo_id} not found")

    deps = dependency_rows(db, repo_id)
    cves = repo_cves(db, repo_id)
    vuln_counts = dict(
        db.execute(select(CVE.package_id, func.count(CVE.id)).group_by(CVE.package_id)).all()
    )

    sec_issues = list(
        db.scalars(
            select(Issue).where(Issue.repository_id == repo_id, Issue.is_security_related.is_(True))
        )
    )
    open_prs = list(
        db.scalars(
            select(PullRequest).where(
                PullRequest.repository_id == repo_id, PullRequest.state == "open"
            )
        )
    )
    sec_commits = list(
        db.scalars(
            select(Commit).where(Commit.repository_id == repo_id, Commit.is_security_related.is_(True))
        )
    )

    severity_counts: dict[str, int] = {}
    for c in cves:
        s = (c.severity or "UNKNOWN").upper()
        severity_counts[s] = severity_counts.get(s, 0) + 1

    return {
        "repository": {
            "id": repo.id,
            "full_name": repo.full_name,
            "description": repo.description,
            "primary_language": repo.primary_language,
            "languages": list((repo.languages or {}).keys()),
            "stars": repo.stars,
            "forks": repo.forks,
            "contributors": repo.contributors_count,
            "open_issues": repo.open_issues,
            "security_score": repo.security_score,
            "security_files": repo.security_files or [],
            "created_at": str(repo.created_at_gh) if repo.created_at_gh else None,
            "last_push": str(repo.pushed_at_gh) if repo.pushed_at_gh else None,
        },
        "counts": {
            "dependencies": len(deps),
            "vulnerabilities": len(cves),
            "by_severity": severity_counts,
            "security_issues": len(sec_issues),
            "open_prs": len(open_prs),
        },
        "dependencies": [
            {
                "name": pkg.name,
                "ecosystem": pkg.ecosystem,
                "version": dep.version,
                "manifest": dep.manifest,
                "advisories": vuln_counts.get(pkg.id, 0),
            }
            for dep, pkg in deps[:max_deps]
        ],
        "vulnerabilities": [
            {
                "id": c.id,
                "identifier": c.identifier,
                "severity": c.severity,
                "cvss": c.cvss_score,
                "package": c.package.name if c.package else None,
                "affected_versions": c.affected_versions,
                "fixed_version": c.fixed_version,
                "cwe_ids": c.cwe_ids or [],
                "published": str(c.published_at) if c.published_at else None,
                "summary": (c.summary or "")[:280],
            }
            for c in cves[:max_cves]
        ],
        "security_issues": [
            {"number": i.number, "title": i.title, "state": i.state, "url": i.url}
            for i in sec_issues[:20]
        ],
        "open_prs": [
            {"number": p.number, "title": p.title, "url": p.url} for p in open_prs[:20]
        ],
        "security_commits": [
            {"sha": (c.sha or "")[:10], "message": (c.message or "").splitlines()[0][:120]}
            for c in sec_commits[:20]
        ],
    }
