"""Pluggable AI summariser: Gemini Flash, Ollama, or a deterministic fallback.

The fallback is important: it is computed entirely from the REAL collected data,
so the product is useful even with no AI key — and it never fabricates repos/CVEs.
"""
from __future__ import annotations

import json
from typing import Any

import httpx

from app.config import settings


def _prompt(context: dict[str, Any]) -> str:
    return (
        "You are a senior application security engineer. Using ONLY the JSON data "
        "provided (which was collected from public GitHub and vulnerability APIs), "
        "write a concise security assessment. Do not invent facts not present in the "
        "data. Respond as strict JSON with keys: overview, security_posture, "
        "architecture, authentication, secrets, dependency_risks, sensitive_files "
        "(array), recommendations (array of short strings). Data:\n\n"
        + json.dumps(context, default=str)[:14000]
    )


def _call_gemini(prompt: str) -> dict | None:
    if not settings.gemini_api_key:
        return None
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent?key={settings.gemini_api_key}"
    )
    try:
        resp = httpx.post(
            url,
            json={
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
            },
            timeout=60,
        )
        resp.raise_for_status()
        text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(text)
    except Exception:
        return None


def _call_groq(prompt: str) -> dict | None:
    if not settings.groq_api_key:
        return None
    try:
        resp = httpx.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization": f"Bearer {settings.groq_api_key}"},
            json={
                "model": settings.groq_model,
                "messages": [{"role": "user", "content": prompt}],
                "response_format": {"type": "json_object"},
                "temperature": 0.2,
            },
            timeout=60,
        )
        resp.raise_for_status()
        return json.loads(resp.json()["choices"][0]["message"]["content"])
    except Exception:
        return None


def _call_ollama(prompt: str) -> dict | None:
    try:
        resp = httpx.post(
            f"{settings.ollama_host}/api/generate",
            json={"model": settings.ollama_model, "prompt": prompt, "stream": False, "format": "json"},
            timeout=120,
        )
        resp.raise_for_status()
        return json.loads(resp.json()["response"])
    except Exception:
        return None


def _fallback(context: dict[str, Any]) -> dict:
    repo = context.get("repository", {})
    vulns = context.get("vulnerabilities", [])
    deps = context.get("dependencies", [])
    sec_files = context.get("security_files", [])
    crit = [v for v in vulns if (v.get("severity") or "").upper() == "CRITICAL"]
    high = [v for v in vulns if (v.get("severity") or "").upper() == "HIGH"]

    posture = "strong" if not vulns else "needs attention" if crit or high else "moderate"
    recs: list[str] = []
    if crit or high:
        recs.append(f"Prioritise {len(crit)} critical and {len(high)} high severity advisories.")
    for v in (crit + high)[:5]:
        if v.get("fixed_version") and v.get("package"):
            recs.append(f"Upgrade {v['package']} to {v['fixed_version']} ({v.get('identifier')}).")
    if not sec_files:
        recs.append("Add a SECURITY.md and enable Dependabot to formalise disclosure and updates.")
    if not recs:
        recs.append("No known advisories in the analysed dependencies — keep dependencies current.")

    return {
        "overview": (
            f"{repo.get('full_name')} is a {repo.get('primary_language') or 'multi-language'} "
            f"project with {repo.get('stars', 0):,} stars and {len(deps)} detected dependencies."
        ),
        "security_posture": (
            f"Security posture is {posture}: {len(vulns)} known advisories "
            f"({len(crit)} critical, {len(high)} high) across analysed dependencies."
        ),
        "architecture": (
            f"Primary language {repo.get('primary_language') or 'unknown'}; "
            f"languages present: {', '.join((repo.get('languages') or {}).keys()) or 'n/a'}."
        ),
        "authentication": "Derived from manifests only; review auth libraries in the dependency list.",
        "secrets": (
            "Scan not run in this build. "
            + ("A dependabot/secret-scanning config was detected." if any("dependabot" in f for f in sec_files) else "No secret-scanning config detected in the file tree.")
        ),
        "dependency_risks": (
            f"{len({v.get('package') for v in vulns})} of {len(deps)} dependencies have advisories."
        ),
        "sensitive_files": sec_files[:10],
        "recommendations": recs[:8],
        "_provider": "deterministic-fallback",
    }


def generate_summary(context: dict[str, Any]) -> dict:
    provider = settings.ai_provider.lower()
    result: dict | None = None
    if provider == "gemini":
        result = _call_gemini(_prompt(context))
    elif provider == "groq":
        result = _call_groq(_prompt(context))
    elif provider == "ollama":
        result = _call_ollama(_prompt(context))
    if not result:
        return _fallback(context)
    result.setdefault("_provider", provider)
    return result


# ─────────────────────────────────────────────────────────────────────────
# Generic helpers reused by the investigation platform (JSON + grounded chat).
# These delegate to the SAME provider calls above — no duplicated transport.
# ─────────────────────────────────────────────────────────────────────────

GROUNDING = (
    "You are Sentinel, an autonomous security engineer. You must use ONLY the JSON "
    "data provided, which was collected from public GitHub, OSV, NVD and MITRE CWE "
    "APIs. Never invent repositories, CVEs, packages, versions or facts not present "
    "in the data. If the data does not answer the question, say so plainly."
)


def provider_name() -> str:
    return settings.ai_provider.lower()


def _dispatch_json(prompt: str) -> dict | None:
    provider = settings.ai_provider.lower()
    if provider == "gemini":
        return _call_gemini(prompt)
    if provider == "groq":
        return _call_groq(prompt)
    if provider == "ollama":
        return _call_ollama(prompt)
    return None


def generate_json(instruction: str, context: dict[str, Any]) -> dict | None:
    """Ask the configured provider for a strict-JSON answer to `instruction`,
    grounded in `context`. Returns None if no provider is configured/available so
    callers can supply a deterministic fallback."""
    prompt = (
        f"{GROUNDING}\n\n{instruction}\n\nRespond with strict JSON only.\n\n"
        f"DATA:\n{json.dumps(context, default=str)[:15000]}"
    )
    result = _dispatch_json(prompt)
    if result is not None:
        result.setdefault("_provider", settings.ai_provider.lower())
    return result


def _chat_text(prompt: str) -> str | None:
    """Free-text (non-JSON) completion across providers."""
    provider = settings.ai_provider.lower()
    try:
        if provider == "groq" and settings.groq_api_key:
            resp = httpx.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.groq_api_key}"},
                json={
                    "model": settings.groq_model,
                    "messages": [{"role": "user", "content": prompt}],
                    "temperature": 0.2,
                },
                timeout=60,
            )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]["content"].strip()
        if provider == "gemini" and settings.gemini_api_key:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{settings.gemini_model}:generateContent?key={settings.gemini_api_key}"
            )
            resp = httpx.post(
                url,
                json={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.2}},
                timeout=60,
            )
            resp.raise_for_status()
            return resp.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
        if provider == "ollama":
            resp = httpx.post(
                f"{settings.ollama_host}/api/generate",
                json={"model": settings.ollama_model, "prompt": prompt, "stream": False},
                timeout=120,
            )
            resp.raise_for_status()
            return resp.json()["response"].strip()
    except Exception:
        return None
    return None


def answer(question: str, context: dict[str, Any], history: list[dict] | None = None) -> dict:
    """Grounded Q&A over a repository's collected data (Feature 7)."""
    convo = ""
    for turn in (history or [])[-6:]:
        convo += f"\n{turn.get('role', 'user').upper()}: {turn.get('content', '')}"
    prompt = (
        f"{GROUNDING}\n\nAnswer the developer's question in a concise, direct, "
        "engineering tone. Reference specific packages, CVE ids and versions from "
        "the data where relevant.\n"
        f"{convo}\n\nQUESTION: {question}\n\n"
        f"DATA:\n{json.dumps(context, default=str)[:15000]}"
    )
    text = _chat_text(prompt)
    if text:
        return {"answer": text, "provider": settings.ai_provider.lower(), "grounded": True}
    return {"answer": _fallback_answer(question, context), "provider": "deterministic-fallback", "grounded": True}


def _fallback_answer(question: str, context: dict[str, Any]) -> str:
    """A useful answer computed from real data when no AI provider is available."""
    counts = context.get("counts", {})
    vulns = context.get("vulnerabilities", [])
    repo = context.get("repository", {})
    q = question.lower()

    top = sorted(vulns, key=lambda v: (v.get("cvss") or 0), reverse=True)
    if any(k in q for k in ("first", "prioritise", "prioritize", "most", "worry", "worried")):
        if top:
            v = top[0]
            return (
                f"The highest-severity finding is {v['identifier']} ({v.get('severity')}, "
                f"CVSS {v.get('cvss')}) in {v.get('package')}. "
                + (f"Upgrade {v.get('package')} to {v['fixed_version']} to remediate it." if v.get("fixed_version") else "No fixed version is published yet; apply compensating controls.")
            )
        return "No known advisories were found in the analysed dependencies."
    if "file" in q:
        files = repo.get("security_files", [])
        return ("Security-relevant files detected: " + ", ".join(files[:10])) if files else "No dedicated security files were detected."
    return (
        f"{repo.get('full_name')} has {counts.get('dependencies', 0)} dependencies and "
        f"{counts.get('vulnerabilities', 0)} known advisories "
        f"({counts.get('by_severity', {})}). Ask about what to fix first, a specific "
        "package, or which upgrade removes the most vulnerabilities."
    )
