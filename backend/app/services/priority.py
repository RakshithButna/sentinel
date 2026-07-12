"""Smart prioritisation (Feature 5).

Produces a Priority Score per vulnerability that goes beyond raw CVSS by folding
in signals we can derive from the collected data. Every factor is documented and
computed from real stored values — no external calls, no fabrication.

Factors (each normalised 0..1, then weighted):
  - cvss:              CVSS base score / 10
  - fix_availability:  1.0 if a fixed version exists (actionable now), else 0.2
  - exploit_signal:    heuristic from advisory references mentioning exploit/PoC
  - popularity:        how many advisories the package carries in our data
                       (a "repeat offender" proxy for attack surface)
  - reverse_deps:      how many manifests in this repo pull the package in
  - recency:           newer advisories score higher (more likely relevant)
  - depth:             direct dependencies weigh more than deep/transitive ones
"""
from __future__ import annotations

import re
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import CVE, Dependency, Package, PriorityScore
from app.services.context import repo_cves

WEIGHTS = {
    "cvss": 0.34,
    "fix_availability": 0.16,
    "exploit_signal": 0.14,
    "popularity": 0.12,
    "reverse_deps": 0.10,
    "recency": 0.08,
    "depth": 0.06,
}

_EXPLOIT_RE = re.compile(r"exploit|poc|proof.?of.?concept|metasploit|in.the.wild", re.I)


def _recency_score(published: datetime | None) -> float:
    if not published:
        return 0.4
    now = datetime.now(timezone.utc)
    if published.tzinfo is None:
        published = published.replace(tzinfo=timezone.utc)
    age_years = max(0.0, (now - published).days / 365.0)
    # 0 years -> 1.0, ~6+ years -> ~0.1
    return max(0.1, 1.0 - age_years / 6.0)


def _bucket(score: float) -> str:
    if score >= 0.75:
        return "Upgrade First"
    if score >= 0.55:
        return "Upgrade Soon"
    if score >= 0.35:
        return "Monitor"
    return "Low Priority"


def compute_priorities(db: Session, repo_id: int, persist: bool = True) -> list[dict]:
    cves = repo_cves(db, repo_id)
    if not cves:
        return []

    # advisories-per-package (popularity proxy), across the whole dataset
    pkg_advisories = dict(
        db.execute(select(CVE.package_id, func.count(CVE.id)).group_by(CVE.package_id)).all()
    )
    max_adv = max(pkg_advisories.values(), default=1) or 1

    # reverse deps: how many manifest rows in this repo reference each package
    rev = dict(
        db.execute(
            select(Dependency.package_id, func.count(Dependency.id))
            .where(Dependency.repository_id == repo_id)
            .group_by(Dependency.package_id)
        ).all()
    )
    max_rev = max(rev.values(), default=1) or 1

    direct_pkgs = set(
        db.scalars(
            select(Dependency.package_id).where(
                Dependency.repository_id == repo_id, Dependency.is_direct.is_(True)
            )
        )
    )

    results: list[dict] = []
    for cve in cves:
        cvss = (cve.cvss_score or 0.0) / 10.0
        fix = 1.0 if cve.fixed_version else 0.2
        refs_text = " ".join(cve.references or []) + " " + (cve.summary or "") + " " + (cve.details or "")
        exploit = 1.0 if _EXPLOIT_RE.search(refs_text) else 0.25
        pop = (pkg_advisories.get(cve.package_id, 0) / max_adv) if cve.package_id else 0.0
        rdeps = (rev.get(cve.package_id, 0) / max_rev) if cve.package_id else 0.0
        recency = _recency_score(cve.published_at)
        depth = 1.0 if cve.package_id in direct_pkgs else 0.5

        factors = {
            "cvss": round(cvss, 3),
            "fix_availability": fix,
            "exploit_signal": exploit,
            "popularity": round(pop, 3),
            "reverse_deps": round(rdeps, 3),
            "recency": round(recency, 3),
            "depth": depth,
        }
        score = sum(WEIGHTS[k] * v for k, v in factors.items())
        score = round(min(1.0, score), 4)
        bucket = _bucket(score)

        results.append(
            {
                "cve_id": cve.id,
                "identifier": cve.identifier,
                "package": cve.package.name if cve.package else None,
                "severity": cve.severity,
                "cvss": cve.cvss_score,
                "fixed_version": cve.fixed_version,
                "priority_score": round(score * 100, 1),
                "bucket": bucket,
                "factors": factors,
            }
        )

        if persist:
            existing = db.scalar(
                select(PriorityScore).where(
                    PriorityScore.repository_id == repo_id, PriorityScore.cve_id == cve.id
                )
            )
            if not existing:
                existing = PriorityScore(repository_id=repo_id, cve_id=cve.id)
                db.add(existing)
            existing.score = round(score * 100, 1)
            existing.bucket = bucket
            existing.factors = factors

    if persist:
        db.commit()

    results.sort(key=lambda r: r["priority_score"], reverse=True)
    return results
