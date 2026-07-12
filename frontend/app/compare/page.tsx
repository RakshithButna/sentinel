"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { api, ComparisonData, RepoMetric, Repository, platform } from "@/lib/api";

export default function ComparePage() {
  const [analyzed, setAnalyzed] = useState<Repository[]>([]);
  const [urlA, setUrlA] = useState("");
  const [urlB, setUrlB] = useState("");
  const [result, setResult] = useState<ComparisonData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.repositories().then(setAnalyzed).catch(() => {});
  }, []);

  const run = async () => {
    setError(null);
    setBusy(true);
    try {
      setResult(await platform.compare(urlA, urlB));
    } catch (e: any) {
      setError(e.message.replace(/^\d+:\s*/, ""));
      setResult(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-6 pb-32 pt-32">
      <h1 className="display text-5xl md:text-6xl">Repository Comparison</h1>
      <p className="mt-4 max-w-2xl text-muted">
        Put two analyzed repositories side by side. Pick from ones you've already
        analyzed, or paste any public GitHub URL that has been analyzed.
      </p>

      <div className="mt-10 grid gap-4 rounded-card hairline bg-paper p-6 shadow-soft md:grid-cols-[1fr_1fr_auto]">
        <RepoInput label="Repository A" value={urlA} onChange={setUrlA} options={analyzed} />
        <RepoInput label="Repository B" value={urlB} onChange={setUrlB} options={analyzed} />
        <button
          onClick={run}
          disabled={busy || !urlA || !urlB}
          className="mt-auto rounded-pill bg-accent px-6 py-2.5 text-sm font-medium text-paper transition-transform hover:-translate-y-0.5 disabled:opacity-50"
        >
          {busy ? "Comparing…" : "Compare"}
        </button>
      </div>

      {error && (
        <div className="mt-6 rounded-card border border-severity-critical/30 bg-severity-critical/10 p-4 text-sm text-severity-critical">
          {error}
        </div>
      )}

      {result && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mt-8 space-y-6">
          <div className="rounded-card border border-accent/30 bg-accent-soft p-6">
            <p className="text-[11px] font-medium uppercase tracking-widest text-accent">
              AI comparison · {result.provider}
            </p>
            <p className="mt-2 font-display text-2xl tracking-tight">{result.verdict}</p>
            <p className="mt-2 text-sm leading-relaxed">{result.summary}</p>
          </div>

          <div className="overflow-hidden rounded-card hairline bg-paper shadow-soft">
            <div className="grid grid-cols-3 border-b border-line bg-canvas/50 text-sm font-medium">
              <div className="px-5 py-3 text-muted">Metric</div>
              <div className="px-5 py-3 font-mono">{result.a.full_name}</div>
              <div className="px-5 py-3 font-mono">{result.b.full_name}</div>
            </div>
            {ROWS.map((r) => (
              <CompareRow key={r.key} label={r.label} a={r.get(result.a)} b={r.get(result.b)} higherBetter={r.higherBetter} />
            ))}
          </div>
        </motion.div>
      )}
    </main>
  );
}

const ROWS: { key: string; label: string; get: (m: RepoMetric) => number | string; higherBetter?: boolean }[] = [
  { key: "score", label: "Security score", get: (m) => m.security_score, higherBetter: true },
  { key: "deps", label: "Dependencies", get: (m) => m.dependencies },
  { key: "crit", label: "Critical CVEs", get: (m) => m.critical_cves, higherBetter: false },
  { key: "high", label: "High CVEs", get: (m) => m.high_cves, higherBetter: false },
  { key: "total", label: "Total advisories", get: (m) => m.total_vulnerabilities, higherBetter: false },
  { key: "contrib", label: "Contributors", get: (m) => m.contributors, higherBetter: true },
  { key: "issues", label: "Open issues", get: (m) => m.open_issues },
  { key: "secfiles", label: "Security files", get: (m) => m.security_files, higherBetter: true },
  { key: "langs", label: "Languages", get: (m) => m.languages.slice(0, 4).join(", ") || "—" },
];

function CompareRow({ label, a, b, higherBetter }: { label: string; a: number | string; b: number | string; higherBetter?: boolean }) {
  let aWin = false, bWin = false;
  if (higherBetter !== undefined && typeof a === "number" && typeof b === "number" && a !== b) {
    aWin = higherBetter ? a > b : a < b;
    bWin = !aWin;
  }
  return (
    <div className="grid grid-cols-3 border-b border-line/60 text-sm last:border-0">
      <div className="px-5 py-3 text-muted">{label}</div>
      <div className={`px-5 py-3 ${aWin ? "font-semibold text-severity-low" : ""}`}>{a}</div>
      <div className={`px-5 py-3 ${bWin ? "font-semibold text-severity-low" : ""}`}>{b}</div>
    </div>
  );
}

function RepoInput({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Repository[];
}) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-widest text-muted">{label}</span>
      <input
        list="analyzed-repos"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="owner/repo or GitHub URL"
        className="mt-1 w-full rounded-xl hairline bg-canvas px-3 py-2.5 font-mono text-sm outline-none"
      />
      <datalist id="analyzed-repos">
        {options.map((o) => (
          <option key={o.id} value={o.full_name} />
        ))}
      </datalist>
    </label>
  );
}
