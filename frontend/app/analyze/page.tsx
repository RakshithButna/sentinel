"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Pipeline } from "@/components/Pipeline";
import { api, Job } from "@/lib/api";

const EXAMPLES = [
  "https://github.com/tiangolo/fastapi",
  "https://github.com/pallets/flask",
  "https://github.com/expressjs/express",
];

export default function AnalyzePage() {
  const [url, setUrl] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  const start = async () => {
    setError(null);
    if (!/github\.com/.test(url) && !/^[\w.-]+\/[\w.-]+$/.test(url)) {
      setError("Enter a public GitHub URL like https://github.com/owner/repo");
      return;
    }
    setSubmitting(true);
    try {
      const j = await api.analyze(url);
      setJob(j);
      poll(j.id);
    } catch (e: any) {
      setError(e.message || "Could not start analysis");
    } finally {
      setSubmitting(false);
    }
  };

  const poll = (id: number) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const j = await api.job(id);
        setJob(j);
        if (j.status === "done" || j.status === "failed") {
          if (pollRef.current) clearInterval(pollRef.current);
          if (j.status === "done" && j.repository_id) {
            setTimeout(() => router.push(`/repository/${j.repository_id}`), 900);
          }
          if (j.status === "failed") setError(j.error || "Analysis failed");
        }
      } catch {
        /* keep polling */
      }
    }, 1200);
  };

  return (
    <main className="mx-auto max-w-3xl px-6 pb-32 pt-36">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="display text-5xl md:text-6xl">Analyze a repository</h1>
        <p className="mt-4 text-muted">
          Paste any public GitHub repository. Sentinel reads its real history,
          dependencies and advisories — nothing is fabricated.
        </p>
      </motion.div>

      {!job && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="mt-10"
        >
          <div className="flex items-center gap-2 rounded-pill hairline bg-paper p-2 shadow-soft focus-within:shadow-lift">
            <span className="pl-4 text-muted">/</span>
            <input
              autoFocus
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && start()}
              placeholder="https://github.com/owner/repository"
              className="w-full bg-transparent px-2 py-2 font-mono text-sm outline-none placeholder:text-muted/60"
            />
            <button
              onClick={start}
              disabled={submitting}
              className="flex items-center gap-2 rounded-pill bg-accent px-6 py-2.5 text-sm font-medium text-paper transition-transform hover:-translate-y-0.5 disabled:opacity-60"
            >
              {submitting ? "Starting…" : "Analyze"}
            </button>
          </div>
          {error && <p className="mt-3 text-sm text-severity-critical">{error}</p>}

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">Try:</span>
            {EXAMPLES.map((e) => (
              <button
                key={e}
                onClick={() => setUrl(e)}
                className="rounded-pill hairline bg-paper px-3 py-1 font-mono text-xs text-muted transition-colors hover:text-ink"
              >
                {e.replace("https://github.com/", "")}
              </button>
            ))}
          </div>
        </motion.div>
      )}

      {job && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-10 rounded-card hairline bg-paper p-7 shadow-soft"
        >
          <div className="mb-6 flex items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-widest text-muted">Analyzing</p>
              <p className="font-mono text-lg">{job.repo_full_name}</p>
            </div>
            <div className="text-right">
              <p className="font-display text-3xl tracking-tightest">
                {Math.round(job.progress * 100)}%
              </p>
              <p className="text-xs capitalize text-muted">{job.status}</p>
            </div>
          </div>

          <div className="mb-6 h-1.5 w-full overflow-hidden rounded-pill bg-canvas">
            <motion.div
              className="h-full rounded-pill bg-accent"
              animate={{ width: `${job.progress * 100}%` }}
              transition={{ ease: "easeOut" }}
            />
          </div>

          <Pipeline job={job} />

          {job.status === "done" && (
            <p className="mt-6 text-center text-sm text-severity-low">
              Analysis complete — opening dashboard…
            </p>
          )}
          {job.status === "failed" && (
            <div className="mt-6 rounded-2xl bg-severity-critical/10 p-4 text-sm text-severity-critical">
              {error || job.error}
            </div>
          )}
        </motion.div>
      )}
    </main>
  );
}
