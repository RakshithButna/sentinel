"""Risk Simulator (Feature 4).

Given a package and a target version, computes what a hypothetical upgrade would
remove/leave, using the repository's real stored advisories. Version comparison is
a best-effort semver-ish parse; breaking-change estimation uses the major bump.
"""
from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import CVE, Dependency, Package
from app.services import ai
from app.services.context import build_repo_context

SEVERITY_WEIGHT = {"CRITICAL": 12.0, "HIGH": 7.0, "MEDIUM": 3.0, "LOW": 1.0}


def _parse(v: str | None) -> tuple[int, int, int]:
    if not v:
        return (0, 0, 0)
    nums = re.findall(r"\d+", v)
    nums = [int(n) for n in nums[:3]] + [0, 0, 0]
    return (nums[0], nums[1], nums[2])


def _ge(a: str | None, b: str | None) -> bool:
    """a >= b under a loose semver comparison."""
    return _parse(a) >= _parse(b)


def simulate(db: Session, repo_id: int, package: str, current_version: str | None, target_version: str) -> dict:
    ctx = build_repo_context(db, repo_id)

    pkg = db.scalar(select(Package).where(Package.name == package))
    ecosystem = pkg.ecosystem if pkg else None

    # advisories affecting this package within this repo's dataset
    cves = []
    if pkg:
        cves = list(db.scalars(select(CVE).where(CVE.package_id == pkg.id)))

    removed, remaining = [], []
    for c in cves:
        fixed = c.fixed_version
        # An advisory is resolved if a fix exists and the target reaches it.
        if fixed and _ge(target_version, fixed):
            removed.append(c)
        else:
            remaining.append(c)

    def brief(c: CVE) -> dict:
        return {
            "identifier": c.identifier,
            "severity": c.severity,
            "cvss": c.cvss_score,
            "fixed_version": c.fixed_version,
        }

    cur_major = _parse(current_version)[0]
    tgt_major = _parse(target_version)[0]
    major_jump = max(0, tgt_major - cur_major)
    breaking = major_jump > 0

    removed_weight = sum(SEVERITY_WEIGHT.get((c.severity or "").upper(), 1.0) for c in removed)
    total_weight = sum(SEVERITY_WEIGHT.get((c.severity or "").upper(), 1.0) for c in cves) or 1.0
    risk_reduction = round(removed_weight / total_weight * 100, 1)

    # other repo packages sharing the ecosystem may need coordinated bumps
    affected_packages = []
    if pkg:
        affected_packages = [
            p.name
            for p in db.scalars(
                select(Package)
                .join(Dependency, Dependency.package_id == Package.id)
                .where(Dependency.repository_id == repo_id, Package.ecosystem == ecosystem)
            )
        ]
        affected_packages = sorted(set(affected_packages) - {package})[:12]

    complexity = "Low" if not breaking else ("High" if major_jump >= 2 else "Medium")
    hours = {"Low": "1-2 hours", "Medium": "half a day", "High": "1-3 days"}[complexity]

    instruction = (
        f"A developer is considering upgrading '{package}' from "
        f"{current_version or 'current'} to {target_version}. Given the simulation "
        "data, write a short, practical JSON assessment with key 'summary' (2-3 "
        "sentences) explaining the trade-off and whether to proceed."
    )
    sim_ctx = {
        "package": package,
        "ecosystem": ecosystem,
        "current_version": current_version,
        "target_version": target_version,
        "removed": [brief(c) for c in removed],
        "remaining": [brief(c) for c in remaining],
        "breaking": breaking,
        "risk_reduction": risk_reduction,
        "repository": ctx["repository"]["full_name"],
    }
    ai_res = ai.generate_json(instruction, sim_ctx)
    summary = (
        ai_res.get("summary")
        if ai_res and ai_res.get("summary")
        else (
            f"Upgrading {package} to {target_version} removes {len(removed)} of "
            f"{len(cves)} advisories ({risk_reduction}% risk reduction). "
            + ("This is a major version jump — expect breaking changes and budget testing time." if breaking else "No major version jump — low breaking-change risk.")
        )
    )

    return {
        "package": package,
        "ecosystem": ecosystem,
        "current_version": current_version,
        "target_version": target_version,
        "vulnerabilities_removed": [brief(c) for c in removed],
        "remaining_vulnerabilities": [brief(c) for c in remaining],
        "removed_count": len(removed),
        "remaining_count": len(remaining),
        "breaking_changes": breaking,
        "major_version_jump": major_jump,
        "affected_packages": affected_packages,
        "risk_reduction": risk_reduction,
        "migration_complexity": complexity,
        "estimated_engineering_time": hours,
        "summary": summary,
        "provider": ai_res.get("_provider") if ai_res else "deterministic-fallback",
        "before": {"total": len(cves)},
        "after": {"total": len(remaining)},
    }
