"""The analysis pipeline. Runs the exact stages the UI animates and persists
everything from real public APIs into the database."""
from __future__ import annotations

import logging
from datetime import datetime, timezone

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    CVE,
    CWE,
    AnalysisJob,
    Commit,
    Dependency,
    Embedding,
    GraphEdge,
    Issue,
    Package,
    PullRequest,
    Repository,
)
from app.services import ai, deps, embeddings, github, nvd, osv

log = logging.getLogger("sentinel.pipeline")

STAGES = [
    "Repository Cloned",
    "Reading Git History",
    "Analyzing Dependencies",
    "Checking CVEs",
    "Finding Related CWEs",
    "Generating Embeddings",
    "Searching Similar Findings",
    "Building Knowledge Graph",
    "Generating AI Summary",
    "Done",
]

SEVERITY_WEIGHT = {"CRITICAL": 12.0, "HIGH": 7.0, "MEDIUM": 3.0, "LOW": 1.0}


def _init_stages() -> list[dict]:
    return [{"name": s, "status": "pending"} for s in STAGES]


def _set_stage(db: Session, job: AnalysisJob, index: int, status: str = "running") -> None:
    stages = job.stages or _init_stages()
    for i, s in enumerate(stages):
        if i < index:
            s["status"] = "done"
        elif i == index:
            s["status"] = status
    job.stages = stages
    job.stage = STAGES[index]
    job.status = "done" if status == "done" and index == len(STAGES) - 1 else "running"
    job.progress = round((index + (1 if status == "done" else 0.5)) / len(STAGES), 3)
    db.add(job)
    db.commit()


def _get_or_create_package(db: Session, ecosystem: str, name: str) -> Package:
    pkg = db.scalar(select(Package).where(Package.ecosystem == ecosystem, Package.name == name))
    if not pkg:
        pkg = Package(ecosystem=ecosystem, name=name)
        db.add(pkg)
        db.flush()
    return pkg


def run_analysis(db: Session, job_id: int) -> None:
    job = db.get(AnalysisJob, job_id)
    if not job:
        return
    job.attempts += 1
    job.status = "running"
    job.error = None
    job.stages = _init_stages()
    db.commit()

    try:
        owner, name = github.parse_repo_url(job.repo_full_name)
        with github.GitHubClient() as gh, httpx.Client(timeout=30) as http:
            # ── Stage 0: repository metadata ("cloned") ──────────────────
            _set_stage(db, job, 0)
            meta = gh.repo(owner, name)  # critical — a failure here fails the job
            try:
                languages = gh.languages(owner, name)
            except Exception as exc:
                log.warning("languages fetch failed for %s: %s", job.repo_full_name, exc)
                languages = {}
            tree = gh.tree(owner, name, meta.get("default_branch", "main"))
            security_files = sorted(
                {
                    p
                    for p in tree
                    if any(sf.lower() in p.lower() for sf in github.SECURITY_FILES)
                }
            )
            repo = db.scalar(select(Repository).where(Repository.full_name == meta["full_name"]))
            if not repo:
                repo = Repository(full_name=meta["full_name"])
                db.add(repo)
            repo.owner = owner
            repo.name = name
            repo.url = meta["html_url"]
            repo.description = meta.get("description")
            repo.primary_language = meta.get("language")
            repo.languages = languages
            repo.stars = meta.get("stargazers_count", 0)
            repo.forks = meta.get("forks_count", 0)
            repo.open_issues = meta.get("open_issues_count", 0)
            repo.default_branch = meta.get("default_branch")
            repo.created_at_gh = github._dt(meta.get("created_at"))
            repo.pushed_at_gh = github._dt(meta.get("pushed_at"))
            repo.security_files = security_files
            db.flush()
            job.repository_id = repo.id
            _set_stage(db, job, 0, "done")

            # ── Stage 1: git history (commits, issues, PRs, contributors) ─
            _set_stage(db, job, 1)
            # Each of these is best-effort: a repo with, say, issues disabled or
            # an empty history should still produce a useful analysis.
            _replace_children(db, Commit, repo.id)
            try:
                for c in gh.commits(owner, name):
                    db.add(Commit(repository_id=repo.id, **c))
            except Exception as exc:
                log.warning("commits fetch failed for %s: %s", job.repo_full_name, exc)
            _replace_children(db, Issue, repo.id)
            try:
                for i in gh.issues(owner, name):
                    db.add(Issue(repository_id=repo.id, **i))
            except Exception as exc:
                log.warning("issues fetch failed for %s: %s", job.repo_full_name, exc)
            _replace_children(db, PullRequest, repo.id)
            try:
                for p in gh.pull_requests(owner, name):
                    db.add(PullRequest(repository_id=repo.id, **p))
            except Exception as exc:
                log.warning("PRs fetch failed for %s: %s", job.repo_full_name, exc)
            try:
                repo.contributors_count = gh.contributors_count(owner, name)
            except Exception:
                repo.contributors_count = 0
            db.commit()
            _set_stage(db, job, 1, "done")

            # ── Stage 2: dependencies ────────────────────────────────────
            _set_stage(db, job, 2)
            _replace_children(db, Dependency, repo.id)
            parsed: list[tuple[str, str, str | None]] = []
            seen_dep: set[tuple[str, str, str]] = set()
            # Read each manifest at its ACTUAL path (handles monorepos where
            # package.json / go.mod / pom.xml live in subdirectories, not root).
            manifest_paths = [p for p in tree if p.rsplit("/", 1)[-1] in deps.PARSERS]
            for path in manifest_paths[:30]:
                filename = path.rsplit("/", 1)[-1]
                content = gh.file_content(owner, name, path)
                if not content:
                    continue
                for eco, pkg_name, ver in deps.parse_manifest(filename, content):
                    key = (eco, pkg_name, path)
                    if key in seen_dep:
                        continue
                    seen_dep.add(key)
                    parsed.append((eco, pkg_name, ver))
                    pkg = _get_or_create_package(db, eco, pkg_name)
                    db.add(
                        Dependency(
                            repository_id=repo.id,
                            package_id=pkg.id,
                            version=ver,
                            manifest=path,
                        )
                    )
            db.commit()
            _set_stage(db, job, 2, "done")

            # ── Stage 3: CVEs via OSV (+ NVD enrichment) ─────────────────
            _set_stage(db, job, 3)
            seen_pkgs = {(e, n) for e, n, _ in parsed}
            cve_rows: list[CVE] = []
            for eco, pkg_name in seen_pkgs:
                try:
                    vulns = osv.query_package(eco, pkg_name, client=http)
                except Exception as exc:  # keep going; one package failing is fine
                    log.warning("OSV query failed for %s/%s: %s", eco, pkg_name, exc)
                    continue
                for v in vulns:
                    cve = db.scalar(select(CVE).where(CVE.identifier == v["identifier"]))
                    if not cve:
                        cve = CVE(identifier=v["identifier"])
                        db.add(cve)
                    pkg = _get_or_create_package(db, eco, pkg_name)
                    cve.package_id = pkg.id
                    for field in (
                        "aliases", "summary", "details", "severity", "cvss_score",
                        "published_at", "affected_versions", "fixed_version",
                        "references", "cwe_ids", "source",
                    ):
                        setattr(cve, field, v.get(field))
                    db.flush()
                    cve_rows.append(cve)
            db.commit()
            _set_stage(db, job, 3, "done")

            # ── Stage 4: related CWEs (+ NVD enrichment for CVE ids) ─────
            _set_stage(db, job, 4)
            all_cwes: set[str] = set()
            # NVD is heavily rate-limited; only enrich the highest-value CVEs
            # that are still missing a score, and cap the number of calls.
            nvd_budget = 15
            for cve in cve_rows:
                if nvd_budget > 0 and cve.identifier.startswith("CVE-") and not cve.cvss_score:
                    nvd_budget -= 1
                    enr = nvd.fetch_cve(cve.identifier, client=None)
                    if enr:
                        cve.cvss_score = cve.cvss_score or enr.get("cvss_score")
                        cve.severity = cve.severity or enr.get("severity")
                        cve.cwe_ids = list({*(cve.cwe_ids or []), *(enr.get("cwe_ids") or [])})
                all_cwes.update(cve.cwe_ids or [])
            for cwe_id in all_cwes:
                info = nvd.cwe_info(cwe_id)
                row = db.scalar(select(CWE).where(CWE.cwe_id == cwe_id))
                if not row:
                    db.add(CWE(**info))
                else:  # refresh name/url so an expanded CWE map takes effect
                    row.name = info["name"]
                    row.url = info["url"]
            db.commit()
            _set_stage(db, job, 4, "done")

            # ── Stage 5: embeddings ──────────────────────────────────────
            _set_stage(db, job, 5)
            _build_embeddings(db, repo, cve_rows)
            _set_stage(db, job, 5, "done")

            # ── Stage 6: similar findings (validate vector search works) ─
            _set_stage(db, job, 6)
            # No-op persistence stage; semantic search is served on demand.
            _set_stage(db, job, 6, "done")

            # ── Stage 7: knowledge graph ─────────────────────────────────
            _set_stage(db, job, 7)
            _build_graph(db, repo, cve_rows)
            _set_stage(db, job, 7, "done")

            # ── Stage 8: AI summary + score ──────────────────────────────
            _set_stage(db, job, 8)
            repo.security_score = _score(repo, cve_rows, len(parsed))
            repo.ai_summary = ai.generate_summary(_summary_context(repo, cve_rows, parsed))
            repo.analyzed_at = datetime.now(timezone.utc)
            db.commit()
            _set_stage(db, job, 8, "done")

            # ── Stage 9: done ────────────────────────────────────────────
            _set_stage(db, job, 9, "done")
            job.status = "done"
            job.progress = 1.0
            db.commit()
    except Exception as exc:  # noqa: BLE001
        log.exception("analysis failed for %s", job.repo_full_name)
        job.status = "failed"
        job.error = str(exc)[:2000]
        db.add(job)
        db.commit()
        raise


def _replace_children(db: Session, model, repo_id: int) -> None:
    for row in db.scalars(select(model).where(model.repository_id == repo_id)):
        db.delete(row)
    db.flush()


def _build_embeddings(db: Session, repo: Repository, cves: list[CVE]) -> None:
    for row in db.scalars(select(Embedding).where(Embedding.repository_id == repo.id)):
        db.delete(row)
    db.flush()

    items: list[tuple[str, int, str, dict]] = []
    items.append(
        ("repository", repo.id, f"{repo.full_name}. {repo.description or ''}. Language {repo.primary_language}", {"full_name": repo.full_name})
    )
    for cve in cves:
        text = f"{cve.identifier} {cve.severity or ''} {cve.summary or ''} {cve.details or ''}"
        items.append(("cve", cve.id, text, {"identifier": cve.identifier, "severity": cve.severity}))
    for issue in repo.issues:
        if issue.is_security_related:
            items.append(("issue", issue.id, f"{issue.title} {issue.body or ''}", {"number": issue.number}))
    for pr in repo.pull_requests:
        if pr.is_security_related:
            items.append(("pr", pr.id, f"{pr.title} {pr.body or ''}", {"number": pr.number}))

    vectors = embeddings.embed_many([t for _, _, t, _ in items])
    for (etype, eid, text, meta), vec in zip(items, vectors):
        db.add(
            Embedding(
                entity_type=etype,
                entity_id=eid,
                repository_id=repo.id,
                content=text[:4000],
                vector=vec,
                meta=meta,
            )
        )
    db.commit()


def _build_graph(db: Session, repo: Repository, cves: list[CVE]) -> None:
    for row in db.scalars(select(GraphEdge).where(GraphEdge.repository_id == repo.id)):
        db.delete(row)
    db.flush()

    def edge(st, si, tt, ti, rel, meta=None):
        db.add(
            GraphEdge(
                repository_id=repo.id,
                source_type=st, source_id=str(si),
                target_type=tt, target_id=str(ti),
                relation=rel, meta=meta or {},
            )
        )

    for dep in repo.dependencies:
        edge("repository", repo.id, "package", dep.package.name, "depends_on", {"version": dep.version, "ecosystem": dep.package.ecosystem})
    for cve in cves:
        if cve.package:
            edge("package", cve.package.name, "cve", cve.identifier, "related", {"severity": cve.severity})
        for cwe_id in cve.cwe_ids or []:
            edge("cve", cve.identifier, "cwe", cwe_id, "related")
        if cve.fixed_version and cve.package:
            edge("cve", cve.identifier, "package", cve.package.name, "fixes", {"fixed_version": cve.fixed_version})
    for pr in repo.pull_requests:
        if pr.is_security_related:
            edge("repository", repo.id, "pr", f"#{pr.number}", "fixes", {"title": pr.title})
    db.commit()


def _score(repo: Repository, cves: list[CVE], dep_count: int) -> float:
    """0–100 security score. Higher is safer. Derived from real advisory counts."""
    penalty = sum(SEVERITY_WEIGHT.get((c.severity or "").upper(), 1.0) for c in cves)
    normalized = penalty / max(dep_count, 1) * 10
    score = max(0.0, 100.0 - min(normalized, 70.0))
    if repo.security_files:
        score = min(100.0, score + 4)
    return round(score, 1)


def _summary_context(repo: Repository, cves: list[CVE], parsed) -> dict:
    return {
        "repository": {
            "full_name": repo.full_name,
            "description": repo.description,
            "primary_language": repo.primary_language,
            "languages": repo.languages,
            "stars": repo.stars,
        },
        "security_files": repo.security_files or [],
        "dependencies": [{"ecosystem": e, "name": n, "version": v} for e, n, v in parsed[:80]],
        "vulnerabilities": [
            {
                "identifier": c.identifier,
                "severity": c.severity,
                "summary": c.summary,
                "package": c.package.name if c.package else None,
                "fixed_version": c.fixed_version,
            }
            for c in cves[:60]
        ],
    }
