"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  api,
  bucketColor,
  CVE,
  Dependency,
  GraphData,
  PlaybookData,
  PriorityItem,
  Repository,
  TimelineEvent,
  platform,
} from "@/lib/api";
import { Card, ScoreRing, Stat } from "@/components/ui";
import {
  LanguagesBar,
  RiskOverTime,
  SeverityDonut,
  TopPackagesBar,
} from "@/components/Charts";
import { VulnList } from "@/components/VulnList";
import { Timeline } from "@/components/Timeline";
import { KnowledgeGraph } from "@/components/KnowledgeGraph";
import { AISummary } from "@/components/AISummary";
import { AIChat } from "@/components/AIChat";

const TABS = [
  "Overview",
  "Vulnerabilities",
  "Priorities",
  "Dependencies",
  "Timeline",
  "Knowledge Graph",
  "AI Summary",
  "Playbooks",
  "Ask AI",
] as const;
type Tab = (typeof TABS)[number];

export default function RepositoryDashboard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const repoId = Number(id);

  const [repo, setRepo] = useState<Repository | null>(null);
  const [cves, setCves] = useState<CVE[]>([]);
  const [deps, setDeps] = useState<Dependency[]>([]);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [graph, setGraph] = useState<GraphData | null>(null);
  const [priorities, setPriorities] = useState<PriorityItem[] | null>(null);
  const [playbooks, setPlaybooks] = useState<PlaybookData[] | null>(null);
  const [genning, setGenning] = useState(false);
  const [tab, setTab] = useState<Tab>("Overview");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.repository(repoId).then(setRepo).catch((e) => setError(e.message));
    api.vulnerabilities(repoId).then(setCves).catch(() => {});
    api.dependencies(repoId).then(setDeps).catch(() => {});
    api.timeline(repoId).then(setTimeline).catch(() => {});
    api.graph(repoId).then(setGraph).catch(() => {});
  }, [repoId]);

  // Lazy-load the new tabs' data on first open (keeps initial load fast).
  useEffect(() => {
    if (tab === "Priorities" && priorities === null)
      platform.priorities(repoId).then(setPriorities).catch(() => setPriorities([]));
    if (tab === "Playbooks" && playbooks === null)
      platform.playbooks(repoId).then(setPlaybooks).catch(() => setPlaybooks([]));
  }, [tab, repoId, priorities, playbooks]);

  const generatePlaybooks = async () => {
    setGenning(true);
    try {
      setPlaybooks(await platform.generatePlaybooks(repoId));
    } finally {
      setGenning(false);
    }
  };

  if (error)
    return (
      <main className="mx-auto max-w-4xl px-6 pt-40 text-center">
        <p className="text-severity-critical">{error}</p>
        <Link href="/repositories" className="mt-4 inline-block text-accent">
          ← Back to repositories
        </Link>
      </main>
    );

  if (!repo)
    return (
      <main className="mx-auto max-w-6xl px-6 pt-36">
        <div className="h-40 animate-pulse rounded-card bg-paper/60" />
        <div className="mt-6 grid gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-card bg-paper/60" />
          ))}
        </div>
      </main>
    );

  const crit = cves.filter((c) => (c.severity || "").toUpperCase() === "CRITICAL").length;
  const high = cves.filter((c) => (c.severity || "").toUpperCase() === "HIGH").length;
  const medium = cves.filter((c) => (c.severity || "").toUpperCase() === "MEDIUM").length;

  return (
    <main className="mx-auto max-w-6xl px-6 pb-32 pt-32">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col items-start gap-6 rounded-card hairline bg-paper p-7 shadow-soft md:flex-row md:items-center"
      >
        <ScoreRing score={repo.security_score} />
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-3xl tracking-tightest">{repo.full_name}</h1>
            <a
              href={repo.url}
              target="_blank"
              rel="noreferrer"
              className="rounded-pill hairline px-3 py-1 text-xs text-muted hover:text-ink"
            >
              GitHub ↗
            </a>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-muted">{repo.description || "—"}</p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">
            {repo.primary_language && (
              <span className="rounded-pill hairline px-3 py-1">{repo.primary_language}</span>
            )}
            <span className="rounded-pill hairline px-3 py-1">{repo.stars.toLocaleString()} stars</span>
            <span className="rounded-pill hairline px-3 py-1">{repo.forks.toLocaleString()} forks</span>
            <span className="rounded-pill hairline px-3 py-1">{repo.contributors_count} contributors</span>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Link
            href={`/repository/${repoId}/investigate`}
            className="group flex items-center justify-center gap-2 rounded-pill bg-accent px-6 py-3.5 text-sm font-medium text-paper shadow-lift transition-transform hover:-translate-y-0.5"
          >
            Start AI Investigation
            <span className="transition-transform group-hover:translate-x-0.5">-&gt;</span>
          </Link>
          <Link
            href={`/repository/${repoId}/simulate`}
            className="rounded-pill hairline bg-paper px-6 py-2.5 text-center text-sm font-medium transition-transform hover:-translate-y-0.5"
          >
            Simulate upgrade
          </Link>
        </div>
      </motion.div>

      {/* Stat cards */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card delay={0}><Stat label="Critical CVEs" value={crit} sub={`${high} high · ${medium} medium`} /></Card>
        <Card delay={0.05}><Stat label="Dependencies" value={deps.length} sub={`${deps.filter((d) => d.vulnerabilities > 0).length} vulnerable`} /></Card>
        <Card delay={0.1}><Stat label="Security files" value={repo.security_files?.length || 0} sub="SECURITY.md, Dependabot…" /></Card>
        <Card delay={0.15}><Stat label="Last update" value={repo.pushed_at_gh ? new Date(repo.pushed_at_gh).toLocaleDateString() : "—"} sub={`analyzed ${new Date(repo.analyzed_at).toLocaleDateString()}`} /></Card>
      </div>

      {/* Tabs */}
      <div className="sticky top-[72px] z-20 mt-8 flex flex-wrap gap-1 rounded-pill hairline bg-paper/80 p-1.5 backdrop-blur">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-pill px-4 py-2 text-sm transition-colors ${
              tab === t ? "bg-ink text-paper" : "text-muted hover:text-ink"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="mt-8">
        {tab === "Overview" && (
          <div className="grid gap-4 md:grid-cols-2">
            <Card><h3 className="mb-4 font-medium">CVEs by severity</h3><SeverityDonut cves={cves} /></Card>
            <Card><h3 className="mb-4 font-medium">Risk over time</h3><RiskOverTime cves={cves} /></Card>
            <Card><h3 className="mb-4 font-medium">Most vulnerable packages</h3><TopPackagesBar deps={deps} /></Card>
            <Card><h3 className="mb-4 font-medium">Languages</h3><LanguagesBar repo={repo} /></Card>
          </div>
        )}
        {tab === "Vulnerabilities" && <VulnList cves={cves} />}
        {tab === "Priorities" && <PriorityTable items={priorities} />}
        {tab === "Dependencies" && <DependencyTable deps={deps} />}
        {tab === "Timeline" && <Card><Timeline events={timeline} /></Card>}
        {tab === "Knowledge Graph" && (graph ? <KnowledgeGraph data={graph} /> : <Skeleton />)}
        {tab === "AI Summary" && <AISummary summary={repo.ai_summary} />}
        {tab === "Playbooks" && (
          <PlaybookGrid playbooks={playbooks} onGenerate={generatePlaybooks} genning={genning} />
        )}
        {tab === "Ask AI" && (
          <div className="h-[70vh] rounded-card hairline bg-paper/60 p-5"><AIChat repoId={repoId} /></div>
        )}
      </div>
    </main>
  );
}

function priorityReasons(p: PriorityItem): string[] {
  const f = p.factors || {};
  const out: string[] = [];
  if (p.cvss != null) out.push(`+ CVSS ${p.cvss}`);
  out.push(p.fixed_version ? `+ Fix available (${p.fixed_version})` : "- No published fix yet");
  if ((f.exploit_signal || 0) > 0.5) out.push("+ Public exploit / PoC references exist");
  if ((f.popularity || 0) >= 0.4) out.push("+ High ecosystem exposure (repeat-offender package)");
  if ((f.reverse_deps || 0) >= 0.4) out.push("+ Referenced by multiple manifests");
  if ((f.recency || 0) >= 0.6) out.push("+ Recently disclosed");
  out.push((f.depth || 0) >= 1 ? "+ Direct dependency (higher reach)" : "- Transitive dependency (lower reach)");
  return out;
}

function bucketRecommendation(bucket: string): string {
  switch (bucket) {
    case "Upgrade First":
      return "Upgrade immediately.";
    case "Upgrade Soon":
      return "Upgrade in the next release cycle.";
    case "Monitor":
      return "Monitor for exploitation; schedule an upgrade.";
    default:
      return "Low priority — batch with routine updates.";
  }
}

function PriorityTable({ items }: { items: PriorityItem[] | null }) {
  if (items === null) return <Skeleton />;
  if (items.length === 0)
    return <p className="py-12 text-center text-sm text-muted">No advisories to prioritise.</p>;
  return (
    <div className="space-y-2">
      <p className="mb-3 text-sm text-muted">
        Ranked by a Priority Score blending CVSS, fix availability, exploit signals,
        package popularity, reverse dependencies, recency and dependency depth.
      </p>
      {items.map((p, i) => (
        <motion.details
          key={p.cve_id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: Math.min(i * 0.02, 0.3) }}
          className="group rounded-card hairline bg-paper p-4 shadow-soft"
        >
          <summary className="flex cursor-pointer list-none items-center gap-4">
            <div className="flex w-16 flex-col items-center">
              <span className="font-display text-2xl tracking-tightest">{Math.round(p.priority_score)}</span>
              <span className="text-[9px] uppercase tracking-widest text-muted">/ 100</span>
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm">{p.identifier}</span>
                <span className="text-xs text-muted">{p.package}</span>
              </div>
              <div className="mt-1 flex items-center gap-2 text-xs text-muted">
                <span>{p.severity}</span>
                {p.cvss != null && <span>· CVSS {p.cvss}</span>}
                {p.fixed_version && <span className="text-severity-low">· fix {p.fixed_version}</span>}
                <span className="text-accent group-open:hidden">· why?</span>
              </div>
            </div>
            <span
              className="rounded-pill px-3 py-1 text-xs font-semibold"
              style={{ color: bucketColor(p.bucket), backgroundColor: `${bucketColor(p.bucket)}18` }}
            >
              {p.bucket}
            </span>
          </summary>

          <div className="mt-4 grid gap-4 border-t border-line pt-4 md:grid-cols-2">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-widest text-muted">Reasoning</p>
              <ul className="mt-2 space-y-1 text-sm">
                {priorityReasons(p).map((r, j) => (
                  <li key={j} className={r.startsWith("+") ? "text-ink" : "text-muted"}>
                    <span className="font-mono">{r.slice(0, 1)}</span> {r.slice(2)}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-widest text-muted">Recommendation</p>
              <p className="mt-2 text-sm font-medium" style={{ color: bucketColor(p.bucket) }}>
                {bucketRecommendation(p.bucket)}
              </p>
              {p.fixed_version && p.package && (
                <p className="mt-1 text-sm text-muted">Upgrade {p.package} to {p.fixed_version}.</p>
              )}
            </div>
          </div>
        </motion.details>
      ))}
    </div>
  );
}

function PlaybookGrid({
  playbooks,
  onGenerate,
  genning,
}: {
  playbooks: PlaybookData[] | null;
  onGenerate: () => void;
  genning: boolean;
}) {
  if (playbooks === null) return <Skeleton />;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-muted">Remediation playbooks generated from this repository's findings.</p>
        <button
          onClick={onGenerate}
          disabled={genning}
          className="rounded-pill bg-ink px-4 py-2 text-sm font-medium text-paper transition-transform hover:-translate-y-0.5 disabled:opacity-60"
        >
          {genning ? "Generating…" : playbooks.length ? "Regenerate" : "Generate playbooks"}
        </button>
      </div>
      {playbooks.length === 0 ? (
        <div className="rounded-card hairline bg-paper p-12 text-center shadow-soft">
          <p className="text-lg font-medium">No playbooks yet</p>
          <p className="mt-2 text-sm text-muted">Generate reusable remediation guides tailored to the detected weaknesses.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {playbooks.map((p) => (
            <motion.div key={p.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="rounded-card hairline bg-paper p-6 shadow-soft">
              <div className="flex items-center justify-between">
                <span className="rounded-pill bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-accent">{p.category}</span>
                <span className="text-xs text-muted">{p.content.difficulty} · {p.content.estimated_time}</span>
              </div>
              <h3 className="mt-3 font-display text-xl tracking-tight">{p.title}</h3>
              <p className="mt-2 text-sm text-muted">{p.content.description}</p>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-accent">Fix steps</summary>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
                  {p.content.fix_steps?.map((s, i) => <li key={i}>{s}</li>)}
                </ol>
              </details>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}

function DependencyTable({ deps }: { deps: Dependency[] }) {
  if (deps.length === 0)
    return <p className="py-12 text-center text-sm text-muted">No dependencies detected in known manifests.</p>;
  return (
    <div className="overflow-hidden rounded-card hairline bg-paper shadow-soft">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-widest text-muted">
            <tr>
              <th className="px-5 py-3 font-medium">Package</th>
              <th className="px-5 py-3 font-medium">Ecosystem</th>
              <th className="px-5 py-3 font-medium">Version</th>
              <th className="px-5 py-3 font-medium">Manifest</th>
              <th className="px-5 py-3 text-right font-medium">Advisories</th>
            </tr>
          </thead>
          <tbody>
            {deps.map((d, i) => (
              <tr key={`${d.ecosystem}-${d.name}-${i}`} className="border-b border-line/60 last:border-0">
                <td className="px-5 py-3 font-mono">{d.name}</td>
                <td className="px-5 py-3 text-muted">{d.ecosystem}</td>
                <td className="px-5 py-3 font-mono text-muted">{d.version || "—"}</td>
                <td className="px-5 py-3 text-muted">{d.manifest}</td>
                <td className="px-5 py-3 text-right">
                  {d.vulnerabilities > 0 ? (
                    <span className="rounded-pill bg-severity-critical/10 px-2.5 py-1 text-xs font-medium text-severity-critical">
                      {d.vulnerabilities}
                    </span>
                  ) : (
                    <span className="text-muted">0</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Skeleton() {
  return <div className="h-[560px] animate-pulse rounded-card bg-paper/60" />;
}
