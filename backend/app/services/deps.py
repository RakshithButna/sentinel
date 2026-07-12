"""Parse dependency manifests into (ecosystem, name, version) tuples.

Best-effort, standard-library only. Real files, real package names.
"""
from __future__ import annotations

import json
import re
import tomllib


def parse_requirements_txt(text: str) -> list[tuple[str, str, str | None]]:
    out: list[tuple[str, str, str | None]] = []
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line or line.startswith("-"):
            continue
        m = re.match(r"^([A-Za-z0-9._-]+)\s*(?:[<>=!~]=?\s*([0-9][^,;\s]*))?", line)
        if m:
            out.append(("PyPI", m.group(1), m.group(2)))
    return out


def parse_pyproject(text: str) -> list[tuple[str, str, str | None]]:
    out: list[tuple[str, str, str | None]] = []
    try:
        data = tomllib.loads(text)
    except Exception:
        return out
    project = data.get("project", {})
    for dep in project.get("dependencies", []) or []:
        m = re.match(r"^([A-Za-z0-9._-]+)\s*(?:[<>=!~]=?\s*([0-9][^,;\s]*))?", dep)
        if m:
            out.append(("PyPI", m.group(1), m.group(2)))
    poetry = data.get("tool", {}).get("poetry", {}).get("dependencies", {})
    for name, spec in poetry.items():
        if name.lower() == "python":
            continue
        ver = spec if isinstance(spec, str) else None
        out.append(("PyPI", name, re.sub(r"^[\^~>=<]+", "", ver) if ver else None))
    return out


def parse_package_json(text: str) -> list[tuple[str, str, str | None]]:
    out: list[tuple[str, str, str | None]] = []
    try:
        data = json.loads(text)
    except Exception:
        return out
    for key in ("dependencies", "devDependencies"):
        for name, ver in (data.get(key) or {}).items():
            clean = re.sub(r"^[\^~>=<\s]+", "", ver) if isinstance(ver, str) else None
            out.append(("npm", name, clean))
    return out


def parse_go_mod(text: str) -> list[tuple[str, str, str | None]]:
    out: list[tuple[str, str, str | None]] = []
    for m in re.finditer(r"^\s*([\w./-]+)\s+v([\w.\-+]+)", text, re.MULTILINE):
        if m.group(1) in ("module", "go", "require", "toolchain"):
            continue
        out.append(("Go", m.group(1), m.group(2)))
    return out


def parse_cargo_toml(text: str) -> list[tuple[str, str, str | None]]:
    out: list[tuple[str, str, str | None]] = []
    try:
        data = tomllib.loads(text)
    except Exception:
        return out
    for name, spec in (data.get("dependencies") or {}).items():
        ver = spec if isinstance(spec, str) else (spec.get("version") if isinstance(spec, dict) else None)
        out.append(("crates.io", name, ver))
    return out


def parse_pom_xml(text: str) -> list[tuple[str, str, str | None]]:
    out: list[tuple[str, str, str | None]] = []
    for m in re.finditer(
        r"<dependency>.*?<groupId>(.*?)</groupId>.*?<artifactId>(.*?)</artifactId>"
        r"(?:.*?<version>(.*?)</version>)?.*?</dependency>",
        text,
        re.DOTALL,
    ):
        name = f"{m.group(1).strip()}:{m.group(2).strip()}"
        out.append(("Maven", name, (m.group(3) or "").strip() or None))
    return out


PARSERS = {
    "requirements.txt": parse_requirements_txt,
    "pyproject.toml": parse_pyproject,
    "package.json": parse_package_json,
    "go.mod": parse_go_mod,
    "Cargo.toml": parse_cargo_toml,
    "pom.xml": parse_pom_xml,
}


def parse_manifest(filename: str, text: str) -> list[tuple[str, str, str | None]]:
    parser = PARSERS.get(filename)
    return parser(text) if parser else []
