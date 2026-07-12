"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { api, SearchResult } from "@/lib/api";

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 40);
    else {
      setQuery("");
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        setResults(await api.search(query));
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [query]);

  const go = (r: SearchResult) => {
    setOpen(false);
    if (r.repository_id) router.push(`/repository/${r.repository_id}`);
  };

  const NAV = [
    { label: "Repositories", href: "/repositories", hint: "Browse analyzed repos" },
    { label: "Compare repositories", href: "/compare", hint: "Side-by-side security" },
    { label: "Analyze a repository", href: "/analyze", hint: "Add a new repo" },
    { label: "Semantic search", href: "/search", hint: "Search findings by meaning" },
  ];
  const navMatches = NAV.filter(
    (n) => !query || n.label.toLowerCase().includes(query.toLowerCase())
  );
  const goNav = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-start justify-center bg-ink/20 px-4 pt-[12vh] backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
        >
          <motion.div
            className="w-full max-w-2xl overflow-hidden rounded-card hairline bg-paper shadow-lift"
            initial={{ y: -16, scale: 0.98, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: -16, scale: 0.98, opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-line px-5 py-4">
              <svg className="shrink-0 text-muted" width="16" height="16" viewBox="0 0 16 16" fill="none">
                <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Semantic search — JWT vulnerability, SQL injection, insecure deserialization…"
                className="w-full bg-transparent text-base outline-none placeholder:text-muted/70"
              />
              {loading && <span className="text-xs text-muted">searching…</span>}
            </div>
            <div className="max-h-[50vh] overflow-y-auto p-2">
              {navMatches.length > 0 && (
                <div className="mb-1">
                  <p className="px-4 py-1.5 text-[10px] font-medium uppercase tracking-widest text-muted">Go to</p>
                  {navMatches.map((n) => (
                    <button
                      key={n.href}
                      onClick={() => goNav(n.href)}
                      className="flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left transition-colors hover:bg-canvas"
                    >
                      <span className="rounded-pill hairline px-2.5 py-0.5 text-[11px] uppercase tracking-wide text-muted">nav</span>
                      <span className="flex-1 truncate text-sm">{n.label}</span>
                      <span className="text-xs text-muted">{n.hint}</span>
                    </button>
                  ))}
                </div>
              )}
              {results.length === 0 && query && !loading && (
                <p className="px-4 py-6 text-center text-sm text-muted">
                  No finding matches yet. Try a broader security concept.
                </p>
              )}
              {results.length > 0 && (
                <p className="px-4 py-1.5 text-[10px] font-medium uppercase tracking-widest text-muted">Findings</p>
              )}
              {results.map((r, i) => (
                <button
                  key={`${r.entity_type}-${r.entity_id}-${i}`}
                  onClick={() => go(r)}
                  className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition-colors hover:bg-canvas"
                >
                  <span className="rounded-pill bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-accent">
                    {r.entity_type}
                  </span>
                  <span className="flex-1 truncate text-sm">{r.content}</span>
                  <span className="font-mono text-xs text-muted">{r.similarity}%</span>
                </button>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
