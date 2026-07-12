"""AI Investigation orchestrator (Features 1 & 2).

Runs a streamed, multi-step investigation over a repository's ALREADY-collected
data (reusing the analysis pipeline's output) and produces a structured
Engineering Memory. Steps are written to the DB progressively so the frontend can
stream them. All content is grounded in real stored data.
"""
from __future__ import annotations

import logging
import time
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    EngineeringMemory,
    GraphEdge,
    Investigation,
    InvestigationStep,
    Repository,
)
from app.services import ai, nvd
from app.services.context import build_repo_context
from app.services.priority import compute_priorities
from app.services.search import semantic_search

log = logging.getLogger("sentinel.investigation")

STEPS = [
    "Reading repository metadata",
    "Reading dependency manifests",
    "Checking OSV database",
    "Checking NVD",
    "Matching MITRE CWE",
    "Reading recent pull requests",
    "Finding similar historical vulnerabilities",
    "Analyzing dependency relationships",
    "Building security graph",
    "Generating remediation strategy",
    "Generating engineering memory",
]

# a short, human-perceptible delay so the "watch the AI think" stream feels live
STEP_DELAY = 0.55


def _now():
    return datetime.now(timezone.utc)


def _init_steps(db: Session, inv: Investigation) -> None:
    for i, name in enumerate(STEPS):
        db.add(InvestigationStep(investigation_id=inv.id, order=i, name=name, status="pending"))
    db.commit()


def _advance(db: Session, inv: Investigation, order: int, detail: str) -> None:
    step = db.scalar(
        select(InvestigationStep).where(
            InvestigationStep.investigation_id == inv.id, InvestigationStep.order == order
        )
    )
    if step:
        step.status = "running"
        step.started_at = _now()
        db.commit()
        time.sleep(STEP_DELAY)
        step.status = "done"
        step.detail = detail
        step.finished_at = _now()
    inv.stage = STEPS[order]
    inv.progress = round((order + 1) / len(STEPS), 3)
    db.commit()


def run_investigation(db: Session, investigation_id: int) -> None:
    inv = db.get(Investigation, investigation_id)
    if not inv:
        return
    inv.status = "running"
    inv.error = None
    db.commit()
    if not inv.steps:
        _init_steps(db, inv)

    try:
        ctx = build_repo_context(db, inv.repository_id)
        counts = ctx["counts"]
        repo = ctx["repository"]
        vulns = ctx["vulnerabilities"]
        deps = ctx["dependencies"]
        sev = counts["by_severity"]

        # ── derived facts used to write grounded reasoning ──────────────
        manifests = sorted({d["manifest"] for d in deps if d.get("manifest")})
        ecosystems = sorted({d["ecosystem"] for d in deps})
        vulnerable_deps = sorted([d for d in deps if d.get("advisories")], key=lambda d: d["advisories"], reverse=True)
        top_cve = vulns[0] if vulns else None
        with_cvss = len([v for v in vulns if v.get("cvss")])
        crit_cvss = len([v for v in vulns if (v.get("cvss") or 0) >= 9.0])

        # risk share per package (severity-weighted) — drives the recommendation
        pkg_weight: dict[str, float] = {}
        for v in vulns:
            w = {"CRITICAL": 12, "HIGH": 7, "MEDIUM": 3, "LOW": 1}.get((v.get("severity") or "").upper(), 1)
            if v.get("package"):
                pkg_weight[v["package"]] = pkg_weight.get(v["package"], 0) + w
        total_weight = sum(pkg_weight.values()) or 1
        top_pkg, top_pkg_w = (max(pkg_weight.items(), key=lambda x: x[1]) if pkg_weight else (None, 0))
        top_pkg_share = round(top_pkg_w / total_weight * 100)

        # Step 0 — metadata
        _advance(db, inv, 0, "\n".join(filter(None, [
            f"{repo['full_name']} — {repo.get('primary_language') or 'multi-language'} project, {repo.get('stars', 0):,} stars, {repo.get('contributors', 0)} contributors.",
            f"Default branch analysed; last pushed {(repo.get('last_push') or 'n/a')[:10]}.",
            f"{len(repo.get('security_files', []))} security-relevant files detected (SECURITY.md, workflows, Dependabot).",
        ])))

        # Step 1 — dependency manifests
        d1 = [f"Found {counts['dependencies']} dependencies across {len(manifests)} package manifest(s)."]
        if ecosystems:
            d1.append(f"Ecosystems in play: {', '.join(ecosystems)}.")
        if vulnerable_deps:
            t = vulnerable_deps[0]
            d1.append(f"{t['name']} carries the most exposure ({t['advisories']} advisories), declared in {t['manifest']}.")
        _advance(db, inv, 1, "\n".join(d1))

        # Step 2 — OSV
        d2 = [f"OSV returned {counts['vulnerabilities']} advisories affecting {len(pkg_weight)} package(s)."]
        if top_cve:
            d2.append(f"Highest severity: {top_cve['identifier']} (CVSS {top_cve.get('cvss', 'n/a')}) in {top_cve.get('package')}.")
        d2.append(f"Severity mix: {sev.get('CRITICAL', 0)} critical, {sev.get('HIGH', 0)} high, {sev.get('MEDIUM', 0)} medium, {sev.get('LOW', 0)} low.")
        _advance(db, inv, 2, "\n".join(d2))

        # Step 3 — NVD
        _advance(db, inv, 3, "\n".join([
            f"NVD provided CVSS scores for {with_cvss} of {counts['vulnerabilities']} advisories.",
            f"{crit_cvss} advisory(ies) score CVSS >= 9.0 (critical).",
        ]))

        # Step 4 — CWE (resolve friendly names from the MITRE map, not stored rows)
        cwe_ids = sorted({c for v in vulns for c in (v.get("cwe_ids") or [])})
        cwe_names = [nvd.cwe_info(cid)["name"] for cid in cwe_ids[:8]]
        d4 = [f"Matched {len(cwe_ids)} distinct weakness type(s) (MITRE CWE)."]
        if cwe_names:
            d4.append("Most relevant: " + "; ".join(cwe_names[:4]) + ".")
        _advance(db, inv, 4, "\n".join(d4))

        # Step 5 — PRs / issues / commits
        _advance(db, inv, 5, "\n".join([
            f"Reviewed {counts['open_prs']} open pull request(s) and {counts['security_issues']} security-related issue(s).",
            f"{len(ctx.get('security_commits', []))} security-flagged commit(s) in recent history.",
        ]))

        # Step 6 — similar historical findings
        similar = []
        if top_cve:
            try:
                similar = semantic_search(db, f"{top_cve['identifier']} {top_cve.get('summary', '')}", limit=6, entity_type="cve")
            except Exception as exc:
                log.warning("similar-search step failed: %s", exc)
        similar_pkgs = sorted({(s.get("meta") or {}).get("identifier") for s in similar if (s.get("meta") or {}).get("identifier")})
        d6 = [f"Searched engineering memory for patterns like {top_cve['identifier'] if top_cve else 'the findings'}."]
        if similar_pkgs:
            d6.append("Semantically similar historical advisories: " + ", ".join(list(similar_pkgs)[:5]) + ".")
        else:
            d6.append("No strongly similar prior findings in memory yet.")
        _advance(db, inv, 6, "\n".join(d6))

        # Step 7 — dependency relationships
        priorities = compute_priorities(db, inv.repository_id, persist=True)
        upgrade_first = [p for p in priorities if p["bucket"] in ("Upgrade First", "Upgrade Soon")]
        d7 = [f"Ranked {len(priorities)} finding(s) by priority; {len(upgrade_first)} warrant near-term upgrades."]
        if top_pkg:
            d7.append(f"{top_pkg} concentrates the most weighted risk (~{top_pkg_share}% of the total).")
        _advance(db, inv, 7, "\n".join(d7))

        # Step 8 — graph
        edge_count = len(list(db.scalars(select(GraphEdge).where(GraphEdge.repository_id == inv.repository_id))))
        _advance(db, inv, 8, f"Security graph built: {edge_count} relationship(s) linking repository, packages, CVEs and CWEs.")

        # Step 9 — remediation reasoning + recommendation
        with_fix = [v for v in vulns if v.get("fixed_version")]
        d9 = []
        if vulns:
            d9.append(
                f"Reasoning: {len(with_fix)} of {len(vulns)} advisories already have fixed versions, "
                "so these are upgrade candidates rather than zero-day risks."
            )
            if top_pkg:
                d9.append(f"Recommendation: upgrade {top_pkg} first — this addresses roughly {top_pkg_share}% of the repository's weighted risk.")
        else:
            d9.append("No known advisories in the analysed dependencies. Recommendation: keep dependencies current and monitor.")
        _advance(db, inv, 9, "\n".join(d9))

        # final step: generate the engineering memory
        step10 = db.scalar(
            select(InvestigationStep).where(
                InvestigationStep.investigation_id == inv.id, InvestigationStep.order == 10
            )
        )
        if step10:
            step10.status = "running"
            step10.started_at = _now()
            db.commit()

        memory = _build_memory(ctx, priorities, cwe_names, similar)
        mem = db.scalar(select(EngineeringMemory).where(EngineeringMemory.investigation_id == inv.id))
        if not mem:
            mem = EngineeringMemory(investigation_id=inv.id, repository_id=inv.repository_id)
            db.add(mem)
        mem.title = f"Security investigation — {ctx['repository']['full_name']}"
        mem.sections = memory["sections"]
        mem.confidence = memory["confidence"]
        mem.provider = memory["provider"]
        db.commit()

        if step10:
            step10.status = "done"
            step10.detail = f"Engineering memory generated (confidence {memory['confidence']}%)"
            step10.finished_at = _now()
        inv.stage = "Investigation Complete"
        inv.progress = 1.0
        inv.status = "done"
        db.commit()
    except Exception as exc:  # noqa: BLE001
        log.exception("investigation %s failed", investigation_id)
        inv.status = "failed"
        inv.error = str(exc)[:2000]
        db.commit()
        raise


MEMORY_KEYS = [
    "what_happened",
    "why_it_happened",
    "evidence",
    "affected_dependencies",
    "affected_packages",
    "related_cves",
    "related_cwes",
    "potential_root_cause",
    "recommended_fix",
    "recommended_upgrade_order",
    "long_term_prevention",
    "engineering_policy_recommendation",
    "testing_recommendations",
    "rollback_strategy",
    "lessons_learned",
]


def _confidence(ctx: dict) -> float:
    vulns = ctx["vulnerabilities"]
    if not vulns:
        return 60.0
    with_cvss = len([v for v in vulns if v.get("cvss")])
    with_fix = len([v for v in vulns if v.get("fixed_version")])
    completeness = (with_cvss + with_fix) / (2 * len(vulns))
    return round(55 + completeness * 40, 1)


def _build_memory(ctx: dict, priorities: list[dict], cwe_names: list[str], similar: list[dict]) -> dict:
    confidence = _confidence(ctx)
    instruction = (
        "Produce a structured 'Engineering Memory' for this repository's security "
        "state. Return strict JSON with EXACTLY these string keys (arrays where the "
        "name is plural): what_happened, why_it_happened, evidence, "
        "affected_dependencies (array), affected_packages (array), related_cves "
        "(array), related_cwes (array), potential_root_cause, recommended_fix, "
        "recommended_upgrade_order (array of short steps), long_term_prevention, "
        "engineering_policy_recommendation, testing_recommendations, "
        "rollback_strategy, lessons_learned. Base every statement strictly on the "
        "provided data."
    )
    ai_result = ai.generate_json(instruction, {**ctx, "priorities": priorities[:15], "similar": similar})
    if ai_result:
        sections = {k: ai_result.get(k) for k in MEMORY_KEYS if k in ai_result}
        if len(sections) >= 8:
            return {"sections": sections, "confidence": confidence, "provider": ai_result.get("_provider", ai.provider_name())}

    return {"sections": _fallback_memory(ctx, priorities, cwe_names), "confidence": confidence, "provider": "deterministic-fallback"}


def _fallback_memory(ctx: dict, priorities: list[dict], cwe_names: list[str]) -> dict:
    repo = ctx["repository"]
    vulns = ctx["vulnerabilities"]
    counts = ctx["counts"]
    crit = [v for v in vulns if (v.get("severity") or "").upper() == "CRITICAL"]
    high = [v for v in vulns if (v.get("severity") or "").upper() == "HIGH"]
    vuln_pkgs = sorted({v.get("package") for v in vulns if v.get("package")})
    upgrade_first = [p for p in priorities if p["bucket"] in ("Upgrade First", "Upgrade Soon")]

    return {
        "what_happened": (
            f"Analysis of {repo['full_name']} surfaced {counts['vulnerabilities']} known "
            f"advisories across {counts['dependencies']} dependencies "
            f"({len(crit)} critical, {len(high)} high)."
        ),
        "why_it_happened": (
            "The project depends on package versions that fall within the affected "
            "ranges of published advisories in OSV/NVD."
        ),
        "evidence": (
            f"{counts['vulnerabilities']} advisories matched by package+version; "
            f"severity breakdown {counts['by_severity']}. Security-relevant files: "
            f"{len(repo.get('security_files', []))}."
        ),
        "affected_dependencies": [d["name"] for d in ctx["dependencies"] if d.get("advisories")][:20],
        "affected_packages": vuln_pkgs[:20],
        "related_cves": [v["identifier"] for v in vulns[:20]],
        "related_cwes": cwe_names or [c for v in vulns for c in (v.get("cwe_ids") or [])][:10],
        "potential_root_cause": (
            "Outdated transitive/direct dependencies not yet upgraded to their fixed "
            "releases; likely absence of automated dependency updates."
        ),
        "recommended_fix": (
            "Upgrade the affected packages to their fixed versions, starting with the "
            "highest priority items identified below."
        ),
        "recommended_upgrade_order": [
            f"{p['package']} -> {p['fixed_version']} ({p['identifier']}, {p['bucket']})"
            for p in upgrade_first[:10]
            if p.get("fixed_version")
        ]
        or ["No fixed versions available for the current findings; monitor for patches."],
        "long_term_prevention": (
            "Enable Dependabot/Renovate, pin and regularly bump dependencies, and add "
            "CI gates that fail on new critical/high advisories."
        ),
        "engineering_policy_recommendation": (
            "Adopt a policy: no critical advisories in production dependencies; high "
            "severity must be remediated within an agreed SLA."
        ),
        "testing_recommendations": (
            "Run the full test suite after each upgrade; add regression tests around "
            "code paths using the upgraded packages; smoke-test critical flows."
        ),
        "rollback_strategy": (
            "Upgrade in a branch, deploy behind a flag or to staging, and keep the "
            "previous lockfile so a revert is a single lockfile restore + redeploy."
        ),
        "lessons_learned": (
            "Dependency risk accumulates silently; continuous monitoring and small, "
            "frequent upgrades are cheaper than large, urgent ones."
        ),
    }
