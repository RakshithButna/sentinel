"""AI Playbooks (Feature 3).

Generates reusable remediation playbooks tailored to a repository's actual
findings (its CWEs, ecosystems and vulnerable packages). Uses the AI provider
when available, with deterministic templates as a grounded fallback.
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Playbook
from app.services import ai
from app.services.context import build_repo_context

# CWE / ecosystem signals -> candidate playbooks
CWE_PLAYBOOKS = {
    "CWE-1321": ("fix-prototype-pollution", "Fix Prototype Pollution", "Injection"),
    "CWE-89": ("fix-sql-injection", "Fix SQL Injection", "Injection"),
    "CWE-79": ("fix-xss", "Fix Cross-Site Scripting", "Injection"),
    "CWE-502": ("fix-insecure-deserialization", "Fix Insecure Deserialization", "Deserialization"),
    "CWE-287": ("fix-insecure-jwt", "Fix Insecure JWT / Authentication", "Authentication"),
    "CWE-918": ("fix-ssrf", "Fix Server-Side Request Forgery", "SSRF"),
    "CWE-1333": ("fix-redos", "Fix Regular Expression DoS", "Availability"),
    "CWE-798": ("secrets-rotation", "Secrets Rotation", "Secrets"),
}

DIFFICULTY = {"Injection": "Medium", "Authentication": "Hard", "Secrets": "Medium", "SSRF": "Medium"}


def _template(slug: str, title: str, category: str, ctx: dict) -> dict:
    vuln_pkgs = sorted({v.get("package") for v in ctx["vulnerabilities"] if v.get("package")})[:8]
    ecosystems = sorted({d["ecosystem"] for d in ctx["dependencies"]})
    return {
        "description": f"Remediation playbook for {title.lower()} in {ctx['repository']['full_name']}.",
        "risk": "Exploitation can lead to data exposure, integrity loss, or remote code execution depending on context.",
        "detection": f"Look for the pattern across {', '.join(ecosystems) or 'the codebase'}; affected packages here include {', '.join(vuln_pkgs) or 'n/a'}.",
        "fix_steps": [
            "Identify the exact affected dependency versions from the vulnerability list.",
            "Upgrade each affected package to its fixed version.",
            "Refactor any first-party code using the vulnerable API safely.",
            "Re-run the analysis to confirm the advisory no longer matches.",
        ],
        "verification_steps": [
            "Run the full test suite.",
            "Re-scan dependencies (re-analyze the repo in Sentinel).",
            "Confirm zero remaining advisories for the affected packages.",
        ],
        "prevention": "Enable automated dependency updates and add a CI gate that blocks new critical/high advisories.",
        "references": ["https://cwe.mitre.org", "https://osv.dev"],
        "estimated_time": "2-6 hours",
        "difficulty": DIFFICULTY.get(category, "Medium"),
    }


def generate_playbooks(db: Session, repo_id: int) -> list[dict]:
    ctx = build_repo_context(db, repo_id)
    present_cwes = {c for v in ctx["vulnerabilities"] for c in (v.get("cwe_ids") or [])}
    ecosystems = {d["ecosystem"] for d in ctx["dependencies"]}

    candidates: dict[str, tuple[str, str, str]] = {}
    for cwe, spec in CWE_PLAYBOOKS.items():
        if cwe in present_cwes:
            candidates[spec[0]] = spec
    # ecosystem-driven staples
    if "npm" in ecosystems:
        candidates.setdefault("upgrade-vulnerable-npm", ("upgrade-vulnerable-npm", "Upgrade Vulnerable npm Packages", "Dependencies"))
    if any(f.endswith(".yml") for f in ctx["repository"].get("security_files", []) if isinstance(f, str)):
        candidates.setdefault("secure-github-actions", ("secure-github-actions", "Secure GitHub Actions", "CI/CD"))
    # always offer secrets rotation as a baseline hygiene playbook
    candidates.setdefault("secrets-rotation", ("secrets-rotation", "Secrets Rotation", "Secrets"))

    out: list[dict] = []
    for slug, title, category in candidates.values():
        instruction = (
            f"Create a remediation playbook titled '{title}' for this repository. "
            "Return strict JSON with keys: description, risk, detection, fix_steps "
            "(array), verification_steps (array), prevention, references (array), "
            "estimated_time, difficulty. Ground it in the repository's real packages "
            "and findings."
        )
        content = ai.generate_json(instruction, ctx)
        provider = content.get("_provider") if content else "deterministic-fallback"
        if not content or "fix_steps" not in content:
            content = _template(slug, title, category, ctx)
        content.pop("_provider", None)

        pb = db.scalar(
            select(Playbook).where(Playbook.repository_id == repo_id, Playbook.slug == slug)
        )
        if not pb:
            pb = Playbook(repository_id=repo_id, slug=slug)
            db.add(pb)
        pb.title = title
        pb.category = category
        pb.content = content
        pb.provider = provider
        db.flush()
        out.append({"id": pb.id, "slug": slug, "title": title, "category": category, "content": content, "provider": provider})
    db.commit()
    return out


def list_playbooks(db: Session, repo_id: int) -> list[dict]:
    rows = db.scalars(select(Playbook).where(Playbook.repository_id == repo_id).order_by(Playbook.title))
    return [
        {"id": p.id, "slug": p.slug, "title": p.title, "category": p.category, "content": p.content, "provider": p.provider}
        for p in rows
    ]
