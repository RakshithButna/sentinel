"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { api, Repository } from "@/lib/api";
import { Reveal } from "@/components/Reveal";

export function RecentlyInvestigated() {
  const [repos, setRepos] = useState<Repository[] | null>(null);

  useEffect(() => {
    api.repositories().then(setRepos).catch(() => setRepos([]));
  }, []);

  if (repos !== null && repos.length === 0) return null;

  return (
    <section className="mx-auto max-w-6xl px-6 py-24">
      <Reveal>
        <div className="flex items-end justify-between">
          <div>
            <h2 className="display text-4xl md:text-5xl">Recently investigated</h2>
            <p className="mt-4 max-w-2xl text-muted">
              Real public repositories, already analyzed with live vulnerability
              intelligence. Click any one to explore its investigation instantly.
            </p>
          </div>
          <Link href="/repositories" className="hidden text-sm text-accent hover:underline md:block">
            View all
          </Link>
        </div>
      </Reveal>

      <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {repos === null
          ? Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-[76px] animate-pulse rounded-card bg-paper/60" />
            ))
          : repos.slice(0, 9).map((r, i) => (
              <motion.div
                key={r.id}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: Math.min(i * 0.05, 0.4) }}
              >
                <Link
                  href={`/repository/${r.id}`}
                  className="flex items-center gap-3 rounded-card hairline bg-paper px-4 py-3.5 shadow-soft transition-transform hover:-translate-y-1"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                    style={{ background: `${scoreColor(r.security_score)}1a` }}
                  >
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                      <path
                        d="M2.5 7.5 5.5 10.5 11.5 3.5"
                        stroke={scoreColor(r.security_score)}
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-sm">{r.full_name}</span>
                    <span className="block truncate text-xs text-muted">
                      {r.primary_language || "—"} · {r.stars.toLocaleString()} stars
                    </span>
                  </span>
                  <span className="shrink-0 font-display text-lg tracking-tightest" style={{ color: scoreColor(r.security_score) }}>
                    {Math.round(r.security_score)}
                  </span>
                </Link>
              </motion.div>
            ))}
      </div>
    </section>
  );
}

function scoreColor(score: number): string {
  return score >= 80 ? "#4C9A5A" : score >= 55 ? "#E0A100" : "#D6203A";
}
