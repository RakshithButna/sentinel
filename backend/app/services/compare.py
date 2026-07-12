"""Repository Comparison (Feature 9).

Compares two ALREADY-ANALYSED repositories side by side using stored data, and
asks the AI for a short comparison summary. If a repo hasn't been analysed yet,
the caller is told to analyse it first (we never fabricate a comparison).
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Repository
from app.services import ai, github
from app.services.context import build_repo_context


class NotAnalyzed(Exception):
    def __init__(self, full_name: str):
        self.full_name = full_name
        super().__init__(full_name)


def _resolve(db: Session, url_or_name: str) -> Repository:
    owner, name = github.parse_repo_url(url_or_name)
    full_name = f"{owner}/{name}"
    repo = db.scalar(select(Repository).where(Repository.full_name == full_name))
    if not repo:
        raise NotAnalyzed(full_name)
    return repo


def _metrics(ctx: dict) -> dict:
    repo = ctx["repository"]
    counts = ctx["counts"]
    sev = counts["by_severity"]
    vulnerable = [d for d in ctx["dependencies"] if d.get("advisories")]
    most_vulnerable = sorted(vulnerable, key=lambda d: d["advisories"], reverse=True)[:5]
    return {
        "full_name": repo["full_name"],
        "security_score": repo["security_score"],
        "dependencies": counts["dependencies"],
        "critical_cves": sev.get("CRITICAL", 0),
        "high_cves": sev.get("HIGH", 0),
        "total_vulnerabilities": counts["vulnerabilities"],
        "contributors": repo["contributors"],
        "languages": repo["languages"],
        "open_issues": repo["open_issues"],
        "security_files": len(repo.get("security_files", [])),
        "most_vulnerable_packages": [{"name": d["name"], "advisories": d["advisories"]} for d in most_vulnerable],
        "last_push": repo.get("last_push"),
    }


def compare(db: Session, url_a: str, url_b: str) -> dict:
    repo_a = _resolve(db, url_a)
    repo_b = _resolve(db, url_b)
    ctx_a = build_repo_context(db, repo_a.id)
    ctx_b = build_repo_context(db, repo_b.id)
    a, b = _metrics(ctx_a), _metrics(ctx_b)

    instruction = (
        "Compare these two repositories' security posture. Return strict JSON with "
        "key 'summary' (3-4 sentences) naming which is in better shape and why, and "
        "key 'verdict' (a short phrase). Base it strictly on the metrics."
    )
    ai_res = ai.generate_json(instruction, {"a": a, "b": b})
    if ai_res and ai_res.get("summary"):
        summary, verdict, provider = ai_res["summary"], ai_res.get("verdict", ""), ai_res.get("_provider")
    else:
        better = a["full_name"] if a["security_score"] >= b["security_score"] else b["full_name"]
        summary = (
            f"{a['full_name']} scores {a['security_score']} with {a['total_vulnerabilities']} "
            f"advisories; {b['full_name']} scores {b['security_score']} with "
            f"{b['total_vulnerabilities']}. {better} is currently in better shape."
        )
        verdict = f"{better} is safer"
        provider = "deterministic-fallback"

    return {"a": a, "b": b, "summary": summary, "verdict": verdict, "provider": provider}
