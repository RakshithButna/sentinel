"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { api, SearchResult } from "@/lib/api";

const EXAMPLES = ["JWT vulnerability", "SQL injection", "Insecure deserialization", "SSRF", "ReDoS"];
const FILTERS = ["all", "cve", "repository", "pr", "issue"];

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const router = useRouter();

  const run = async (q?: string) => {
    const term = q ?? query;
    if (!term.trim()) return;
    setQuery(term);
    setLoading(true);
    setSearched(true);
    try {
      setResults(await api.search(term, filter === "all" ? undefined : filter));
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto max-w-4xl px-6 pb-32 pt-36">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="display text-5xl md:text-6xl">Similar incident search</h1>
        <p className="mt-4 text-muted">
          Every finding is embedded. Search by meaning across CVEs, repositories,
          PRs and issues — not just keywords.
        </p>
      </motion.div>

      <div className="mt-8 flex items-center gap-2 rounded-pill hairline bg-paper p-2 shadow-soft focus-within:shadow-lift">
        <svg className="ml-4 shrink-0 text-muted" width="18" height="18" viewBox="0 0 18 18" fill="none">
          <circle cx="8" cy="8" r="5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M12 12l4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && run()}
          placeholder="Describe a vulnerability or pattern…"
          className="w-full bg-transparent px-2 py-2 text-sm outline-none placeholder:text-muted/60"
        />
        <button
          onClick={() => run()}
          className="rounded-pill bg-accent px-6 py-2.5 text-sm font-medium text-paper transition-transform hover:-translate-y-0.5"
        >
          Search
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-pill px-3 py-1 text-xs transition-colors ${
              filter === f ? "bg-ink text-paper" : "hairline text-muted hover:text-ink"
            }`}
          >
            {f}
          </button>
        ))}
        <span className="ml-2 text-xs text-muted">·</span>
        {EXAMPLES.map((e) => (
          <button
            key={e}
            onClick={() => run(e)}
            className="rounded-pill hairline px-3 py-1 text-xs text-muted hover:text-ink"
          >
            {e}
          </button>
        ))}
      </div>

      <div className="mt-10 space-y-3">
        {loading && Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-card bg-paper/60" />)}
        {!loading && searched && results.length === 0 && (
          <p className="py-12 text-center text-sm text-muted">
            No semantic matches. Analyze more repositories to grow the memory.
          </p>
        )}
        {!loading &&
          results.map((r, i) => (
            <motion.button
              key={`${r.entity_type}-${r.entity_id}-${i}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.03, 0.3) }}
              onClick={() => r.repository_id && router.push(`/repository/${r.repository_id}`)}
              className="flex w-full items-center gap-4 rounded-card hairline bg-paper p-5 text-left shadow-soft transition-transform hover:-translate-y-0.5"
            >
              <span className="rounded-pill bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-accent">
                {r.entity_type}
              </span>
              <span className="flex-1 truncate text-sm">{r.content}</span>
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-16 overflow-hidden rounded-pill bg-canvas">
                  <div className="h-full rounded-pill bg-accent" style={{ width: `${r.similarity}%` }} />
                </div>
                <span className="w-12 text-right font-mono text-xs text-muted">{r.similarity}%</span>
              </div>
            </motion.button>
          ))}
      </div>
    </main>
  );
}
