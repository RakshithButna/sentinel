"""OSV.dev client — the open-source vulnerability database.

https://osv.dev/docs/  (no API key required)
"""
from __future__ import annotations

from datetime import datetime
from typing import Any

import httpx
from tenacity import retry, stop_after_attempt, wait_exponential

OSV_QUERY = "https://api.osv.dev/v1/query"


def _dt(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _severity_from_cvss(score: float | None) -> str | None:
    if score is None:
        return None
    if score >= 9.0:
        return "CRITICAL"
    if score >= 7.0:
        return "HIGH"
    if score >= 4.0:
        return "MEDIUM"
    if score > 0:
        return "LOW"
    return None


@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=1, max=10))
def _query(client: httpx.Client, ecosystem: str, name: str) -> list[dict]:
    resp = client.post(OSV_QUERY, json={"package": {"ecosystem": ecosystem, "name": name}})
    resp.raise_for_status()
    return resp.json().get("vulns", []) or []


def normalize_vuln(v: dict[str, Any], ecosystem: str, package: str) -> dict:
    """Turn a raw OSV record into the shape Sentinel stores."""
    cvss_score: float | None = None
    for sev in v.get("severity", []) or []:
        # OSV gives CVSS vectors; we keep the numeric score if present in DB entries
        if isinstance(sev.get("score"), (int, float)):
            cvss_score = float(sev["score"])
    db = v.get("database_specific", {}) or {}
    severity = (db.get("severity") or _severity_from_cvss(cvss_score) or "").upper() or None
    # GitHub advisories use MODERATE; normalise to the MEDIUM bucket the UI expects.
    if severity == "MODERATE":
        severity = "MEDIUM"

    affected_ranges = []
    fixed_version = None
    for aff in v.get("affected", []) or []:
        for rng in aff.get("ranges", []) or []:
            for ev in rng.get("events", []) or []:
                if ev.get("introduced"):
                    affected_ranges.append(f">={ev['introduced']}")
                if ev.get("fixed"):
                    fixed_version = ev["fixed"]

    cwe_ids = [c for c in db.get("cwe_ids", []) or [] if isinstance(c, str)]
    aliases = v.get("aliases", []) or []
    identifier = next((a for a in aliases if a.startswith("CVE-")), v.get("id"))

    return {
        "identifier": identifier,
        "aliases": aliases,
        "summary": v.get("summary"),
        "details": v.get("details"),
        "severity": severity,
        "cvss_score": cvss_score,
        "published_at": _dt(v.get("published")),
        "affected_versions": ", ".join(sorted(set(affected_ranges))) or None,
        "fixed_version": fixed_version,
        "references": [r.get("url") for r in v.get("references", []) or [] if r.get("url")],
        "cwe_ids": cwe_ids,
        "source": "OSV",
        "ecosystem": ecosystem,
        "package": package,
    }


def query_package(ecosystem: str, name: str, client: httpx.Client | None = None) -> list[dict]:
    own = client is None
    client = client or httpx.Client(timeout=30)
    try:
        vulns = _query(client, ecosystem, name)
        return [normalize_vuln(v, ecosystem, name) for v in vulns]
    finally:
        if own:
            client.close()
