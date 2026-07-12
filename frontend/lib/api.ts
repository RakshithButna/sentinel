export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface Job {
  id: number;
  repo_full_name: string;
  repository_id: number | null;
  status: "queued" | "running" | "done" | "failed";
  stage: string | null;
  stages: { name: string; status: "pending" | "running" | "done" }[] | null;
  progress: number;
  error: string | null;
  attempts: number;
}

export interface Repository {
  id: number;
  owner: string;
  name: string;
  full_name: string;
  url: string;
  description: string | null;
  primary_language: string | null;
  languages: Record<string, number> | null;
  stars: number;
  forks: number;
  open_issues: number;
  default_branch: string | null;
  created_at_gh: string | null;
  pushed_at_gh: string | null;
  security_score: number;
  contributors_count: number;
  security_files: string[] | null;
  ai_summary: Record<string, any> | null;
  analyzed_at: string;
}

export interface CVE {
  id: number;
  identifier: string;
  aliases: string[] | null;
  summary: string | null;
  details: string | null;
  severity: string | null;
  cvss_score: number | null;
  published_at: string | null;
  affected_versions: string | null;
  fixed_version: string | null;
  references: string[] | null;
  cwe_ids: string[] | null;
  source: string | null;
  ai_analysis: Record<string, any> | null;
  affected_package: string | null;
}

export interface Dependency {
  ecosystem: string;
  name: string;
  version: string | null;
  manifest: string | null;
  vulnerabilities: number;
}

export interface TimelineEvent {
  kind: string;
  title: string;
  date: string | null;
  url: string | null;
  severity: string | null;
}

export interface GraphData {
  nodes: { id: string; type: string; label: string; meta: Record<string, any> | null }[];
  edges: { id: string; source: string; target: string; relation: string }[];
}

export interface SearchResult {
  entity_type: string;
  entity_id: number;
  repository_id: number | null;
  content: string;
  meta: Record<string, any> | null;
  similarity: number;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${res.status}: ${body || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  analyze: (url: string) =>
    req<Job>("/api/analyze", { method: "POST", body: JSON.stringify({ url }) }),
  job: (id: number) => req<Job>(`/api/jobs/${id}`),
  repositories: () => req<Repository[]>("/api/repositories"),
  repository: (id: number) => req<Repository>(`/api/repository/${id}`),
  deleteRepository: (id: number) =>
    req<{ deleted: number; full_name: string }>(`/api/repository/${id}`, { method: "DELETE" }),
  vulnerabilities: (id: number) => req<CVE[]>(`/api/repository/${id}/vulnerabilities`),
  dependencies: (id: number) => req<Dependency[]>(`/api/repository/${id}/dependencies`),
  timeline: (id: number) => req<TimelineEvent[]>(`/api/repository/${id}/timeline`),
  graph: (id: number) => req<GraphData>(`/api/repository/${id}/knowledge-graph`),
  vulnerability: (id: number) => req<CVE>(`/api/vulnerability/${id}`),
  search: (query: string, entity_type?: string) =>
    req<SearchResult[]>("/api/semantic-search", {
      method: "POST",
      body: JSON.stringify({ query, entity_type, limit: 24 }),
    }),
  stats: () =>
    req<{
      repositories: number;
      vulnerabilities: number;
      dependencies: number;
      by_severity: Record<string, number>;
    }>("/api/stats"),
};

// ─── AI Security Investigation Platform (additive) ───────────────────────

export interface InvestigationStep {
  order: number;
  name: string;
  status: "pending" | "running" | "done";
  detail: string | null;
}

export interface EngineeringMemoryData {
  id: number;
  title: string;
  sections: Record<string, string | string[]>;
  confidence: number;
  provider: string | null;
  pinned: boolean;
}

export interface Investigation {
  id: number;
  repository_id: number;
  title: string;
  status: "queued" | "running" | "done" | "failed";
  stage: string | null;
  progress: number;
  pinned: boolean;
  error: string | null;
  created_at: string;
  has_memory: boolean;
  steps?: InvestigationStep[];
  memory?: EngineeringMemoryData;
}

export interface PriorityItem {
  cve_id: number;
  identifier: string;
  package: string | null;
  severity: string | null;
  cvss: number | null;
  fixed_version: string | null;
  priority_score: number;
  bucket: "Upgrade First" | "Upgrade Soon" | "Monitor" | "Low Priority";
  factors: Record<string, number>;
}

export interface PlaybookData {
  id: number;
  slug: string;
  title: string;
  category: string | null;
  provider: string | null;
  content: {
    description: string;
    risk: string;
    detection: string;
    fix_steps: string[];
    verification_steps: string[];
    prevention: string;
    references: string[];
    estimated_time: string;
    difficulty: string;
  };
}

export interface SimulationData {
  package: string;
  ecosystem: string | null;
  current_version: string | null;
  target_version: string;
  vulnerabilities_removed: { identifier: string; severity: string | null; cvss: number | null; fixed_version: string | null }[];
  remaining_vulnerabilities: { identifier: string; severity: string | null; cvss: number | null; fixed_version: string | null }[];
  removed_count: number;
  remaining_count: number;
  breaking_changes: boolean;
  major_version_jump: number;
  affected_packages: string[];
  risk_reduction: number;
  migration_complexity: string;
  estimated_engineering_time: string;
  summary: string;
  provider: string;
  before: { total: number };
  after: { total: number };
}

export interface ComparisonData {
  a: RepoMetric;
  b: RepoMetric;
  summary: string;
  verdict: string;
  provider: string;
}

export interface RepoMetric {
  full_name: string;
  security_score: number;
  dependencies: number;
  critical_cves: number;
  high_cves: number;
  total_vulnerabilities: number;
  contributors: number;
  languages: string[];
  open_issues: number;
  security_files: number;
  most_vulnerable_packages: { name: string; advisories: number }[];
  last_push: string | null;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export const platform = {
  startInvestigation: (repoId: number, title?: string) =>
    req<Investigation>(`/api/repository/${repoId}/investigations`, {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  investigation: (id: number) => req<Investigation>(`/api/investigations/${id}`),
  listInvestigations: (repoId: number) =>
    req<Investigation[]>(`/api/repository/${repoId}/investigations`),
  pinInvestigation: (id: number) =>
    req<{ id: number; pinned: boolean }>(`/api/investigations/${id}/pin`, { method: "POST" }),
  priorities: (repoId: number) => req<PriorityItem[]>(`/api/repository/${repoId}/priorities`),
  playbooks: (repoId: number) => req<PlaybookData[]>(`/api/repository/${repoId}/playbooks`),
  generatePlaybooks: (repoId: number) =>
    req<PlaybookData[]>(`/api/repository/${repoId}/playbooks`, { method: "POST" }),
  simulate: (repoId: number, pkg: string, current: string, target: string) =>
    req<SimulationData>(`/api/repository/${repoId}/simulate`, {
      method: "POST",
      body: JSON.stringify({ package: pkg, current_version: current, target_version: target }),
    }),
  compare: (urlA: string, urlB: string) =>
    req<ComparisonData>("/api/compare", {
      method: "POST",
      body: JSON.stringify({ url_a: urlA, url_b: urlB }),
    }),
  chat: (repoId: number, message: string, sessionId?: string) =>
    req<{ session_id: string; answer: string; provider: string }>(
      `/api/repository/${repoId}/chat`,
      { method: "POST", body: JSON.stringify({ message, session_id: sessionId }) }
    ),
};

export function bucketColor(bucket: string): string {
  switch (bucket) {
    case "Upgrade First":
      return "#D6203A";
    case "Upgrade Soon":
      return "#FF6A2B";
    case "Monitor":
      return "#E0A100";
    default:
      return "#4C9A5A";
  }
}

export function severityColor(sev: string | null | undefined): string {
  switch ((sev || "").toUpperCase()) {
    case "CRITICAL":
      return "#D6203A";
    case "HIGH":
      return "#FF6A2B";
    case "MEDIUM":
      return "#E0A100";
    case "LOW":
      return "#4C9A5A";
    default:
      return "#6B6862";
  }
}
