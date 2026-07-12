"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { api, Dependency, SimulationData, platform, severityColor } from "@/lib/api";

export default function SimulatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const repoId = Number(id);

  const [deps, setDeps] = useState<Dependency[]>([]);
  const [pkg, setPkg] = useState("");
  const [current, setCurrent] = useState("");
  const [target, setTarget] = useState("");
  const [result, setResult] = useState<SimulationData | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.dependencies(repoId).then((d) => {
      const vulnerable = d.filter((x) => x.vulnerabilities > 0);
      setDeps(vulnerable.length ? vulnerable : d);
    }).catch(() => {});
  }, [repoId]);

  const pickPackage = (name: string) => {
    setPkg(name);
    const dep = deps.find((d) => d.name === name);
    setCurrent(dep?.version || "");
    setResult(null);
  };

  const run = async () => {
    if (!pkg || !target) return;
    setBusy(true);
    try {
      setResult(await platform.simulate(repoId, pkg, current, target));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-6 pb-32 pt-32">
      <Link href={`/repository/${repoId}`} className="text-sm text-muted hover:text-ink">
        Back to dashboard
      </Link>
      <h1 className="display mt-4 text-5xl md:text-6xl">Risk Simulator</h1>
      <p className="mt-4 max-w-2xl text-muted">
        Model an upgrade before you make it. Sentinel uses the repository's real
        advisories to show exactly what a version bump removes and what it leaves.
      </p>

      {/* Controls */}
      <div className="mt-10 grid gap-4 rounded-card hairline bg-paper p-6 shadow-soft md:grid-cols-[1.4fr_1fr_1fr_auto]">
        <label className="block">
          <span className="text-xs uppercase tracking-widest text-muted">Dependency</span>
          <select
            value={pkg}
            onChange={(e) => pickPackage(e.target.value)}
            className="mt-1 w-full rounded-xl hairline bg-canvas px-3 py-2.5 text-sm outline-none"
          >
            <option value="">Select a package…</option>
            {deps.map((d) => (
              <option key={`${d.ecosystem}-${d.name}`} value={d.name}>
                {d.name} {d.vulnerabilities > 0 ? `(${d.vulnerabilities})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs uppercase tracking-widest text-muted">Current</span>
          <input value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="1.2.3" className="mt-1 w-full rounded-xl hairline bg-canvas px-3 py-2.5 font-mono text-sm outline-none" />
        </label>
        <label className="block">
          <span className="text-xs uppercase tracking-widest text-muted">Target</span>
          <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="2.0.0" className="mt-1 w-full rounded-xl hairline bg-canvas px-3 py-2.5 font-mono text-sm outline-none" />
        </label>
        <button
          onClick={run}
          disabled={busy || !pkg || !target}
          className="mt-auto rounded-pill bg-accent px-6 py-2.5 text-sm font-medium text-paper transition-transform hover:-translate-y-0.5 disabled:opacity-50"
        >
          {busy ? "Simulating…" : "Simulate Upgrade"}
        </button>
      </div>

      {result && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mt-8 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Vulnerabilities removed" value={result.removed_count} good />
            <Metric label="Remaining" value={result.remaining_count} />
            <Metric label="Risk reduction" value={`${result.risk_reduction}%`} good />
            <Metric label="Breaking changes" value={result.breaking_changes ? "Likely" : "Unlikely"} />
          </div>

          {/* Before / after */}
          <div className="rounded-card hairline bg-paper p-6 shadow-soft">
            <h3 className="mb-4 font-medium">Before / after</h3>
            <BeforeAfter label="Before" total={result.before.total} max={result.before.total} color="#D6203A" />
            <BeforeAfter label="After" total={result.after.total} max={result.before.total || 1} color="#4C9A5A" />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-card hairline bg-paper p-6 shadow-soft">
              <h3 className="mb-3 font-medium">Removed advisories</h3>
              <div className="space-y-1.5">
                {result.vulnerabilities_removed.map((v) => (
                  <div key={v.identifier} className="flex items-center gap-2 text-sm">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: severityColor(v.severity) }} />
                    <span className="font-mono text-xs">{v.identifier}</span>
                    <span className="text-xs text-muted">{v.severity}</span>
                  </div>
                ))}
                {result.vulnerabilities_removed.length === 0 && <p className="text-sm text-muted">None removed by this target.</p>}
              </div>
            </div>
            <div className="rounded-card hairline bg-paper p-6 shadow-soft">
              <h3 className="mb-3 font-medium">Plan</h3>
              <dl className="space-y-2 text-sm">
                <Row k="Migration complexity" v={result.migration_complexity} />
                <Row k="Estimated time" v={result.estimated_engineering_time} />
                <Row k="Major version jump" v={String(result.major_version_jump)} />
                <Row k="Coordinated packages" v={String(result.affected_packages.length)} />
              </dl>
            </div>
          </div>

          <div className="rounded-card border border-accent/30 bg-accent-soft p-6">
            <p className="text-[11px] font-medium uppercase tracking-widest text-accent">AI assessment · {result.provider}</p>
            <p className="mt-2 text-sm leading-relaxed">{result.summary}</p>
          </div>
        </motion.div>
      )}
    </main>
  );
}

function Metric({ label, value, good }: { label: string; value: React.ReactNode; good?: boolean }) {
  return (
    <div className="rounded-card hairline bg-paper p-5 shadow-soft">
      <p className="text-xs uppercase tracking-widest text-muted">{label}</p>
      <p className={`mt-1 font-display text-3xl tracking-tightest ${good ? "text-severity-low" : ""}`}>{value}</p>
    </div>
  );
}

function BeforeAfter({ label, total, max, color }: { label: string; total: number; max: number; color: string }) {
  const pct = max ? (total / max) * 100 : 0;
  return (
    <div className="mb-3 flex items-center gap-4">
      <span className="w-14 text-xs uppercase tracking-widest text-muted">{label}</span>
      <div className="h-6 flex-1 overflow-hidden rounded-pill bg-canvas">
        <motion.div className="h-full rounded-pill" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }} />
      </div>
      <span className="w-20 text-right font-mono text-sm">{total} advisories</span>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between border-b border-line/60 pb-1.5">
      <dt className="text-muted">{k}</dt>
      <dd className="font-medium">{v}</dd>
    </div>
  );
}
