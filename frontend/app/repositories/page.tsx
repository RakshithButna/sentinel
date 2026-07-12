"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { api, Repository } from "@/lib/api";
import { ScoreRing } from "@/components/ui";

export default function RepositoriesPage() {
  const [repos, setRepos] = useState<Repository[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);

  useEffect(() => {
    api.repositories().then(setRepos).catch((e) => setError(e.message));
  }, []);

  const remove = async (id: number) => {
    setRemovingId(id);
    try {
      await api.deleteRepository(id);
      setRepos((rs) => (rs ? rs.filter((r) => r.id !== id) : rs));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRemovingId(null);
      setConfirmId(null);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-6 pb-32 pt-36">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="display text-5xl md:text-6xl">Repositories</h1>
          <p className="mt-4 text-muted">Everything Sentinel has analyzed, from real public data.</p>
        </div>
        <Link
          href="/analyze"
          className="rounded-pill bg-ink px-6 py-3 text-sm font-medium text-paper transition-transform hover:-translate-y-0.5"
        >
          Analyze new →
        </Link>
      </div>

      {error && <p className="mt-8 text-severity-critical">{error}</p>}

      {!repos && !error && (
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-40 animate-pulse rounded-card bg-paper/60" />
          ))}
        </div>
      )}

      {repos && repos.length === 0 && (
        <div className="mt-16 rounded-card hairline bg-paper p-12 text-center shadow-soft">
          <p className="text-lg font-medium">No repositories yet</p>
          <p className="mt-2 text-muted">
            Seeding may still be running, or start your first analysis.
          </p>
          <Link
            href="/analyze"
            className="mt-6 inline-block rounded-pill bg-accent px-6 py-3 text-sm font-medium text-paper"
          >
            Analyze a repository
          </Link>
        </div>
      )}

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        {repos?.map((r, i) => (
          <motion.div
            key={r.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
          >
            <div className="relative">
              <Link
                href={`/repository/${r.id}`}
                className="flex items-center gap-6 rounded-card hairline bg-paper p-6 pr-14 shadow-soft transition-transform hover:-translate-y-1"
              >
                <ScoreRing score={r.security_score} size={92} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-xl tracking-tight">{r.full_name}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{r.description || "—"}</p>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted">
                    {r.primary_language && (
                      <span className="rounded-pill hairline px-2.5 py-1">{r.primary_language}</span>
                    )}
                    <span className="rounded-pill hairline px-2.5 py-1">{r.stars.toLocaleString()} stars</span>
                    <span className="rounded-pill hairline px-2.5 py-1">
                      {r.contributors_count} contributors
                    </span>
                  </div>
                </div>
              </Link>

              {/* Remove control (with inline confirm) */}
              {confirmId === r.id ? (
                <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-pill hairline bg-paper px-2 py-1 shadow-soft">
                  <span className="pl-1 text-xs text-muted">Remove?</span>
                  <button
                    onClick={() => remove(r.id)}
                    disabled={removingId === r.id}
                    className="rounded-pill bg-severity-critical px-2.5 py-1 text-xs font-medium text-paper disabled:opacity-60"
                  >
                    {removingId === r.id ? "Removing…" : "Yes"}
                  </button>
                  <button
                    onClick={() => setConfirmId(null)}
                    className="rounded-pill hairline px-2.5 py-1 text-xs"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmId(r.id)}
                  aria-label={`Remove ${r.full_name}`}
                  title="Remove repository"
                  className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-severity-critical/10 hover:text-severity-critical"
                >
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                    <path d="M3 4h10M6.5 4V2.8h3V4M5 4l.5 9h5L11 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              )}
            </div>
          </motion.div>
        ))}
      </div>
    </main>
  );
}
