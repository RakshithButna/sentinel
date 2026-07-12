"""GitHub REST + GraphQL client. Reads only public data.

A token is optional but raises the rate limit from 60 to 5000 req/hr.
"""
from __future__ import annotations

import re
import time
from datetime import datetime
from typing import Any

import httpx

from app.config import settings


class GitHubError(RuntimeError):
    """A clear, human-readable GitHub API failure."""

API = "https://api.github.com"
GRAPHQL = "https://api.github.com/graphql"

SECURITY_KEYWORDS = re.compile(
    r"\b(security|vuln|vulnerab|cve|cwe|exploit|xss|csrf|sql\s?injection|rce|"
    r"ssrf|auth(?:entication|orization)?|sanitiz|escap|overflow|deserializ|"
    r"secret|token leak|hardcoded|patch)\b",
    re.IGNORECASE,
)

# Which manifest files we parse, and their ecosystem.
MANIFESTS = {
    "requirements.txt": "PyPI",
    "pyproject.toml": "PyPI",
    "package.json": "npm",
    "go.mod": "Go",
    "Cargo.toml": "crates.io",
    "pom.xml": "Maven",
    "Gemfile": "RubyGems",
    "composer.json": "Packagist",
}

SECURITY_FILES = {
    "SECURITY.md",
    ".github/SECURITY.md",
    "SECURITY.txt",
    ".github/dependabot.yml",
    ".github/workflows",
    ".snyk",
}


def _headers() -> dict[str, str]:
    h = {"Accept": "application/vnd.github+json", "User-Agent": "sentinel-security-memory"}
    if settings.github_token:
        h["Authorization"] = f"Bearer {settings.github_token}"
    return h


def parse_repo_url(url: str) -> tuple[str, str]:
    """Return (owner, name) from a GitHub URL or 'owner/repo' string."""
    url = url.strip().rstrip("/")
    m = re.search(r"github\.com[:/]+([^/]+)/([^/]+?)(?:\.git)?$", url)
    if m:
        return m.group(1), m.group(2)
    if "/" in url and " " not in url:
        owner, _, name = url.partition("/")
        return owner, name.replace(".git", "")
    raise ValueError(f"Could not parse a GitHub owner/repo from: {url!r}")


def _dt(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


class GitHubClient:
    def __init__(self, client: httpx.Client | None = None):
        # follow_redirects handles repos that were renamed/moved (301), e.g.
        # tiangolo/fastapi -> fastapi/fastapi.
        self._client = client or httpx.Client(
            timeout=30, headers=_headers(), follow_redirects=True
        )

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> "GitHubClient":
        return self

    def __exit__(self, *_: Any) -> None:
        self.close()

    def _get(self, path: str, **params: Any) -> httpx.Response:
        """GET with smart retries and clear errors.

        Retries only transient failures (network errors, 5xx, secondary rate
        limits). Non-retryable statuses (404, 409, 451, ...) raise immediately
        with a readable message instead of an opaque RetryError.
        """
        last_error: str | None = None
        for attempt in range(3):
            try:
                resp = self._client.get(f"{API}{path}", params=params or None)
            except httpx.TransportError as exc:  # DNS, connect, read timeouts
                last_error = f"network error contacting GitHub: {exc}"
                time.sleep(2 * (attempt + 1))
                continue

            code = resp.status_code
            if code < 400:
                return resp

            remaining = resp.headers.get("x-ratelimit-remaining")
            body = resp.text.lower()

            if code in (403, 429):
                if remaining == "0" or "api rate limit exceeded" in body:
                    raise GitHubError(
                        "GitHub API rate limit reached. Add a GITHUB_TOKEN to .env "
                        "(or rotate it) to get 5000 requests/hour, then retry."
                    )
                # secondary / abuse rate limit — back off and retry
                last_error = f"GitHub returned 403 for {path} (secondary rate limit)"
                time.sleep(5 * (attempt + 1))
                continue

            if code == 404:
                raise GitHubError(
                    f"Not found (404): {path}. The repository may be private, "
                    "renamed without a redirect, or misspelled."
                )
            if code == 409:
                raise GitHubError(
                    f"Repository is empty or unavailable (409): {path}."
                )
            if code == 451:
                raise GitHubError(f"Repository unavailable for legal reasons (451): {path}.")
            if code >= 500:
                last_error = f"GitHub server error {code} for {path}"
                time.sleep(2 * (attempt + 1))
                continue

            # any other 4xx: report it plainly, no point retrying
            raise GitHubError(f"GitHub returned {code} for {path}: {resp.text[:160]}")

        raise GitHubError(last_error or f"GitHub request failed after retries: {path}")

    # ── high level reads ────────────────────────────────────────────────
    def repo(self, owner: str, name: str) -> dict:
        return self._get(f"/repos/{owner}/{name}").json()

    def languages(self, owner: str, name: str) -> dict:
        return self._get(f"/repos/{owner}/{name}/languages").json()

    def commits(self, owner: str, name: str, limit: int = 40) -> list[dict]:
        data = self._get(f"/repos/{owner}/{name}/commits", per_page=min(limit, 100)).json()
        out = []
        for c in data[:limit]:
            msg = (c.get("commit") or {}).get("message", "")
            out.append(
                {
                    "sha": c.get("sha"),
                    "message": msg,
                    "author": ((c.get("commit") or {}).get("author") or {}).get("name"),
                    "authored_at": _dt(((c.get("commit") or {}).get("author") or {}).get("date")),
                    "url": c.get("html_url"),
                    "is_security_related": bool(SECURITY_KEYWORDS.search(msg)),
                }
            )
        return out

    def issues(self, owner: str, name: str, limit: int = 40) -> list[dict]:
        data = self._get(
            f"/repos/{owner}/{name}/issues", state="all", per_page=min(limit, 100)
        ).json()
        out = []
        for i in data:
            if "pull_request" in i:  # the issues endpoint also returns PRs
                continue
            title = i.get("title") or ""
            labels = [l.get("name") for l in i.get("labels", []) if isinstance(l, dict)]
            text = f"{title} {' '.join(labels)}"
            out.append(
                {
                    "number": i.get("number"),
                    "title": title,
                    "body": i.get("body"),
                    "state": i.get("state"),
                    "labels": labels,
                    "author": (i.get("user") or {}).get("login"),
                    "created_at_gh": _dt(i.get("created_at")),
                    "closed_at_gh": _dt(i.get("closed_at")),
                    "url": i.get("html_url"),
                    "is_security_related": bool(SECURITY_KEYWORDS.search(text)),
                }
            )
        return out[:limit]

    def pull_requests(self, owner: str, name: str, limit: int = 40) -> list[dict]:
        data = self._get(
            f"/repos/{owner}/{name}/pulls", state="all", per_page=min(limit, 100)
        ).json()
        out = []
        for p in data[:limit]:
            title = p.get("title") or ""
            out.append(
                {
                    "number": p.get("number"),
                    "title": title,
                    "body": p.get("body"),
                    "state": p.get("state"),
                    "merged": bool(p.get("merged_at")),
                    "author": (p.get("user") or {}).get("login"),
                    "created_at_gh": _dt(p.get("created_at")),
                    "merged_at_gh": _dt(p.get("merged_at")),
                    "url": p.get("html_url"),
                    "is_security_related": bool(SECURITY_KEYWORDS.search(title)),
                }
            )
        return out

    def contributors_count(self, owner: str, name: str) -> int:
        # anon=1 + per_page=1 lets us read the count from the Link header cheaply
        resp = self._get(f"/repos/{owner}/{name}/contributors", per_page=1, anon="true")
        link = resp.headers.get("link", "")
        m = re.search(r'[?&]page=(\d+)>;\s*rel="last"', link)
        if m:
            return int(m.group(1))
        return len(resp.json())

    def tree(self, owner: str, name: str, branch: str) -> list[str]:
        """Return repo file paths using the git tree API (recursive)."""
        try:
            data = self._get(f"/repos/{owner}/{name}/git/trees/{branch}", recursive="1").json()
        except GitHubError:
            return []
        return [t["path"] for t in data.get("tree", []) if t.get("type") == "blob"]

    def file_content(self, owner: str, name: str, path: str) -> str | None:
        try:
            resp = self._get(f"/repos/{owner}/{name}/contents/{path}")
        except GitHubError:
            return None
        import base64

        data = resp.json()
        if isinstance(data, dict) and data.get("encoding") == "base64":
            try:
                return base64.b64decode(data["content"]).decode("utf-8", "replace")
            except Exception:
                return None
        return None
