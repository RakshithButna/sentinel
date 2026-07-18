# Sentinel

> **What if every security investigation your team ever performed could be searched, replayed, and learned from?**

Sentinel is an AI-powered security investigation platform that transforms any public GitHub repository into a living **engineering memory**.

Instead of just listing vulnerabilities, Sentinel explains:

- **why** they matter
- **how** they happened
- **how** to fix them
- **what** similar incidents occurred before
- **how** to prevent them from happening again

— using only real public security intelligence. Nothing is fabricated; when the AI cannot answer from collected data, it says so.

![Sentinel — never lose security context](images/1.png)

---

## Live Demo

<!-- ─────────────────────────────────────────────────────────────────────
     DEMO LINKS — fill these in when the hosted demo / video are ready.
     Keep the same layout; just replace the "#" placeholders with real URLs.
────────────────────────────────────────────────────────────────────── -->

| | |
|---|---|
| 🌐 **Live app** | _coming soon_ <!-- https://your-demo-url --> |
| 📹 **walkthrough** | https://drive.google.com/file/d/1F7rbAC_8q1UHo7Xie7JUMlfi3ndBF6ip/view?usp=drive_link <!-- https://youtu.be/... --> |
| 📄 **Architecture** | [see below](#architecture) |
| 💻 **Source** | _this repository_ <!-- https://github.com/you/sentinel --> |

---

## Highlights

- ✓ 29 REST endpoints
- ✓ 18 PostgreSQL tables
- ✓ 11-stage AI investigation workflow with grounded, streamed reasoning
- ✓ 4 public security intelligence sources (GitHub, OSV, NVD, MITRE CWE)
- ✓ Vector semantic search over every finding (pgvector + embeddings)
- ✓ Background job processing (Celery + Redis)
- ✓ Explainable AI reasoning and a deterministic no-hallucination fallback
- ✓ Knowledge graph generation with an interactive, animated graph UI
- ✓ Fully Dockerized — one command to run the whole platform

---

## The Problem

Security knowledge is fragmented:

- Developers search **GitHub**.
- Security engineers search **OSV** and **NVD**.
- Architects search **documentation**.
- And previous investigations simply **disappear** — the reasoning behind a fix is lost the moment the PR merges.

Sentinel brings all of that context together into **one AI investigation workspace**, and preserves the outcome as reusable engineering memory a team can search and replay later.

It is not a scanner of your own source code. It is an autonomous analyst over the **dependencies and public security intelligence** surrounding a repository.

---

## Screenshots

**Analyze any public repository** — paste a URL and watch the live pipeline run.

![Analyze a repository](images/2.png)

**Repository dashboard** — real security score, headline stats, and nine tabs. (Kubernetes, score 100.)

![Repository dashboard](images/3.png)

**Overview** — CVEs by severity, risk over time, most vulnerable packages, and languages.

![Overview charts](images/4.png)

**Smart Prioritization** — every finding gets an explainable Priority Score, with the reasoning and a recommendation.

![Priorities with explainable reasoning](images/8.png)

**Vulnerabilities** — every advisory is a real CVE from OSV, with the fixed version.

![Vulnerabilities](images/5.png)

**Vulnerability investigation** — affected/safe versions, description, related CWE, and references.

![Vulnerability investigation](images/6.png)

**Dependencies** — every parsed package, ecosystem, version, and the manifest it came from (monorepo-aware).

![Dependencies](images/9.png)

**Security timeline** — a chronological, severity-colored history built from real events.

![Security timeline](images/10.png)

**AI security summary** — a grounded assessment (here via Groq).

![AI security summary](images/11.png)

**AI Playbooks** — reusable remediation guides generated from the repo's actual weaknesses.

![AI playbooks](images/13.png)

**Self-documenting API** — 29 REST endpoints via FastAPI's OpenAPI docs.

![API docs](images/12.png)

---

## Core Capabilities

### Repository Intelligence
Reads real repository metadata, git history, issues, pull requests, and contributors, and parses every dependency manifest — including manifests nested deep inside monorepo subdirectories (npm, PyPI, Go, Maven, crates.io, and more).

### AI Investigation
A Claude-Code-style three-column workspace where an investigation streams **grounded, multi-line reasoning** across 11 stages (metadata → manifests → OSV → NVD → MITRE CWE → recent PRs → similar historical findings → dependency relationships → security graph → remediation strategy → engineering memory). Completed investigations can be **replayed** like watching an agent think.

### Engineering Memory
Every investigation produces a 15-section structured report — what happened, why, evidence, root cause, recommended fix, upgrade order, long-term prevention, engineering policy, testing, rollback strategy, lessons learned, and a confidence score — saved to PostgreSQL, pinnable, and reopenable.

### Risk Analysis
- **Smart Prioritization** — a transparent Priority Score blending CVSS, fix availability, exploit signals, package popularity, reverse-dependency count, recency, and dependency depth, with per-finding reasoning and clear buckets (Upgrade First / Soon / Monitor / Low).
- **Risk Simulator** — pick a dependency and a target version and see advisories removed, risk reduction, breaking-change likelihood, and estimated migration effort before committing.
- **AI Playbooks** — reusable remediation guides generated from the repository's actual weaknesses.

### Knowledge Discovery
- **Semantic search** across every finding using vector embeddings — search by meaning, not keywords.
- **Knowledge graph** linking repositories, packages, CVEs, CWEs, issues, and PRs, with an animated, searchable, zoomable UI.
- **AI Chat** — grounded Q&A over a repository's collected data.
- **Repository Comparison** — two repositories side by side with an AI verdict.

---

## Architecture

```mermaid
flowchart TD
    User([Developer]) -->|paste repo URL| FE["Next.js 15 frontend<br/>landing · dashboard · investigation workspace<br/>simulator · compare · command palette"]
    FE -->|REST /api| API["FastAPI"]
    API -->|enqueue analysis| Q[("Redis broker")]
    Q --> W["Celery worker<br/>analysis pipeline"]
    API -->|"investigations (threaded)"| INV["Investigation engine<br/>+ Engineering Memory"]

    subgraph SVC["Shared services (reused everywhere)"]
        CTX["context builder"]
        PRIO["priority scoring"]
        AISVC["AI provider abstraction<br/>(pluggable LLMs + deterministic fallback)"]
        EMB["embeddings"]
    end

    W --> SVC
    INV --> SVC

    subgraph EXT["Public data sources (real, live)"]
        GH["GitHub REST + GraphQL"]
        OSV["OSV.dev"]
        NVD["NVD CVE"]
        CWE["MITRE CWE"]
    end

    W --> EXT
    W --> DB[("PostgreSQL + pgvector")]
    INV --> DB
    API --> DB
    SVC --> DB
```

<!-- ─────────────────────────────────────────────────────────────────────
     RENDERED ARCHITECTURE PNG — GitHub's Mermaid rendering can vary by viewer,
     so also export the diagram above to docs/architecture.png and uncomment:
     ![Architecture](docs/architecture.png)
────────────────────────────────────────────────────────────────────── -->
<!-- ![Architecture diagram](docs/architecture.png) -->

**Analysis pipeline** (streamed live in the UI):

```
Cloned -> Git History -> Dependencies -> CVEs -> CWEs ->
Embeddings -> Similar Findings -> Knowledge Graph -> AI Summary -> Done
```

**Investigation reasoning** (each stage emits grounded, multi-line reasoning):

```
Reading metadata -> Reading manifests -> OSV -> NVD -> MITRE CWE ->
Recent PRs -> Similar historical findings -> Dependency relationships ->
Security graph -> Remediation strategy -> Engineering memory
```

---

## Why I Built Sentinel

<!-- Personalize this — it's the most memorable part for a founder. -->

After looking closely at modern application-security platforms, I became interested in one question:

**How can AI *preserve engineering decisions* instead of simply reporting vulnerabilities?**

Sentinel is my exploration of that idea. It combines live GitHub data, public vulnerability intelligence, semantic search, vector embeddings, background workflows, and explainable AI investigations into a single backend platform — one that treats a security finding not as a row in a table but as a decision worth remembering.

---

## Key Engineering Decisions

Deliberate choices, and why they were made:

- **FastAPI** — async-first, typed request/response models via Pydantic, and automatic OpenAPI docs that keep the 29 endpoints self-documenting.
- **PostgreSQL** — a single relational source of truth for repositories, findings, graph edges, and investigations, with strong `ON DELETE CASCADE` guarantees for clean teardown.
- **pgvector** — keeps embeddings *next to* the relational data, so semantic search joins directly against findings instead of syncing a separate vector store.
- **Celery + Redis (not synchronous jobs)** — repository analysis is I/O-heavy (dozens of external API calls). Background workers keep the API responsive and let the UI stream live progress; investigations run on a lightweight threaded path so they stay snappy and decoupled from the heavy analysis queue.
- **sentence-transformers (local embeddings)** — no per-query embedding cost, no external dependency for the core search feature, and deterministic vectors.
- **OSV in addition to NVD** — OSV is ecosystem-aware and maps advisories directly to package + version ranges; NVD enriches with CVSS and CWE. Together they give both breadth and depth.
- **Deterministic fallback for AI** — every AI output has a data-derived fallback, so the product is useful (and never hallucinates) even with no LLM key configured.
- **Separate Investigation Engine from Analysis Engine** — analysis collects and stores facts once; investigation reasons over those stored facts and can be re-run, replayed, and compared without re-hitting external APIs.

---

## Tech stack

| Layer | Stack |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, TypeScript, TailwindCSS, Framer Motion, React Flow, Recharts |
| Backend | FastAPI, Python 3.11, SQLAlchemy 2, Pydantic v2 |
| Database | PostgreSQL 16 + `pgvector` |
| Async | Redis + Celery (+ a threaded runner for investigations) |
| AI | Supports multiple LLM providers, pluggable, with a deterministic fallback |
| Embeddings | `sentence-transformers` (all-MiniLM-L6-v2, 384-dim) |
| Data | GitHub REST + GraphQL, OSV.dev, NVD CVE, MITRE CWE |
| Infra | Docker Compose |

---

## Quick start

```bash
cp .env.example .env
# Recommended: a scopeless GitHub token (60 -> 5000 req/hr), public data only.
#   GITHUB_TOKEN=ghp_xxx
# Optional: an LLM key for richer summaries (otherwise a grounded fallback is used).

docker compose up --build
```

Open:

- Frontend: http://localhost:3001
- API docs: http://localhost:8000/docs

On first boot the seed service analyzes a set of famous open-source repositories with real public APIs, so the app is immediately explorable — no waiting:

**FastAPI · Next.js · Flask · React · LangChain · TensorFlow · Kubernetes · Home Assistant**

> Seeding uses live APIs and honors rate limits. With a `GITHUB_TOKEN` it is smooth; without one it will be slow.

---

## AI providers

Set `AI_PROVIDER` to one of `groq`, `gemini`, `ollama`, or `none`:

- **Groq** (default) — free and fast. Key: https://console.groq.com/keys
- **Gemini** — key: https://aistudio.google.com/app/apikey
- **Ollama** — fully local (`OLLAMA_HOST`, `OLLAMA_MODEL`).
- **none** — uses the deterministic, data-derived fallback.

The AI layer is a thin abstraction, so adding a provider is a single function.

---

## API reference

Core (analysis):

| Method | Path | Description |
|---|---|---|
| POST | `/api/analyze` | Analyze a public repo URL. |
| GET | `/api/jobs/{id}` | Live pipeline status. |
| GET | `/api/repositories` | List analyzed repositories. |
| GET | `/api/repository/{id}` | Repository record + score. |
| DELETE | `/api/repository/{id}` | Remove a repository and all derived data. |
| GET | `/api/repository/{id}/vulnerabilities` | CVEs / advisories. |
| GET | `/api/repository/{id}/dependencies` | Detected dependencies. |
| GET | `/api/repository/{id}/timeline` | Security timeline. |
| GET | `/api/repository/{id}/knowledge-graph` | Graph nodes + edges. |
| GET | `/api/repository/{id}/summary` | AI security summary. |
| POST | `/api/semantic-search` | Vector search across findings. |

Investigation platform:

| Method | Path | Description |
|---|---|---|
| POST | `/api/repository/{id}/investigations` | Start a streamed AI investigation. |
| GET | `/api/investigations/{id}` | Status, steps + engineering memory. |
| GET | `/api/repository/{id}/investigations` | Investigation history. |
| POST | `/api/investigations/{id}/pin` | Pin / unpin a report. |
| GET | `/api/repository/{id}/priorities` | Priority-scored findings + reasoning. |
| POST/GET | `/api/repository/{id}/playbooks` | Generate / list remediation playbooks. |
| POST | `/api/repository/{id}/simulate` | Simulate a dependency upgrade. |
| POST | `/api/repository/{id}/chat` | Grounded Q&A over the repo. |
| POST | `/api/compare` | Compare two analyzed repositories. |

Full interactive schema at `/docs`.

---

## Data model (18 tables)

Analysis: `repositories`, `commits`, `issues`, `pull_requests`, `packages`, `dependencies`, `cves`, `cwes`, `embeddings` (pgvector), `graph_edges`, `analysis_jobs`.

Investigation platform: `investigations`, `investigation_steps`, `engineering_memory`, `playbooks`, `simulation_results`, `priority_scores`, `chat_history`.

Deleting a repository cascades to all derived rows; shared reference data (CVEs, packages, CWEs) is preserved.

---

## Design

Warm off-white canvas (`#F8F6F2`), black ink, orange accent (`#FF6A2B`), pill buttons, hairline borders, generous spacing, and Framer Motion micro-interactions. Inspired by Linear, Vercel, and Raycast. Keyboard-first (Ctrl+K command palette), reduced-motion aware, responsive to mobile.

---

## Honest scope

The backend genuinely calls the public APIs, stores real results, computes real embeddings and priority scores, and grounds every AI output in that data. The investigation reasoning is deterministic and data-derived — no hallucinated CVEs. Authentication, multi-tenant workspaces, and billing are intentionally out of scope: this is a focused, demoable security-investigation product, not an admin panel.

---

## License

MIT
