"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  api,
  CVE,
  Investigation,
  PlaybookData,
  Repository,
  platform,
} from "@/lib/api";
import { ScoreRing } from "@/components/ui";
import { EngineeringMemory } from "@/components/EngineeringMemory";
import { AIChat } from "@/components/AIChat";

type CenterTab = "investigation" | "chat";

export default function InvestigateWorkspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const repoId = Number(id);

  const [repo, setRepo] = useState<Repository | null>(null);
  const [cves, setCves] = useState<CVE[]>([]);
  const [prs, setPrs] = useState<{ number: number; title: string; url: string }[]>([]);
  const [depCount, setDepCount] = useState<number>(0);
  const [history, setHistory] = useState<Investigation[]>([]);
  const [playbooks, setPlaybooks] = useState<PlaybookData[]>([]);
  const [active, setActive] = useState<Investigation | null>(null);
  const [replay, setReplay] = useState<Investigation | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [tab, setTab] = useState<CenterTab>("investigation");
  const [starting, setStarting] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const replayCancel = useRef(false);

  useEffect(() => {
    api.repository(repoId).then(setRepo).catch(() => {});
    api.vulnerabilities(repoId).then(setCves).catch(() => {});
    api.dependencies(repoId).then((d) => setDepCount(d.length)).catch(() => {});
    platform.playbooks(repoId).then(setPlaybooks).catch(() => {});
    fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/repository/${repoId}/prs`)
      .then((r) => r.json())
      .then((all) => setPrs(all.filter((p: any) => p.state === "open").slice(0, 6)))
      .catch(() => {});
    refreshHistory();
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoId]);

  const refreshHistory = useCallback(() => {
    platform.listInvestigations(repoId).then((list) => {
      setHistory(list);
      if (list.length && !active) openInvestigation(list[0].id);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoId, active]);

  const poll = (invId: number) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const inv = await platform.investigation(invId);
        setActive(inv);
        if (inv.status === "done" || inv.status === "failed") {
          if (pollRef.current) clearInterval(pollRef.current);
          platform.listInvestigations(repoId).then(setHistory).catch(() => {});
        }
      } catch { /* keep polling */ }
    }, 1200);
  };

  const openInvestigation = async (invId: number) => {
    setTab("investigation");
    const inv = await platform.investigation(invId);
    setActive(inv);
    if (inv.status === "running" || inv.status === "queued") poll(invId);
  };

  const start = async () => {
    setStarting(true);
    try {
      const inv = await platform.startInvestigation(repoId);
      setActive(inv);
      setTab("investigation");
      poll(inv.id);
      platform.listInvestigations(repoId).then(setHistory).catch(() => {});
    } finally {
      setStarting(false);
    }
  };

  // Investigation Replay — re-streams the stored steps client-side (no re-run).
  const startReplay = async () => {
    if (!active?.steps?.length) return;
    replayCancel.current = false;
    setReplaying(true);
    const steps = active.steps;
    const base: Investigation = {
      ...active,
      status: "running",
      progress: 0,
      memory: undefined,
      steps: steps.map((s) => ({ ...s, status: "pending" })),
    };
    setReplay(base);
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < steps.length; i++) {
      if (replayCancel.current) return;
      setReplay((r) => r && { ...r, stage: steps[i].name, steps: r.steps!.map((s, j) => (j === i ? { ...s, status: "running" } : s)) });
      await sleep(650);
      if (replayCancel.current) return;
      setReplay((r) => r && {
        ...r,
        progress: (i + 1) / steps.length,
        steps: r.steps!.map((s, j) => (j === i ? { ...s, status: "done" } : s)),
      });
      await sleep(350);
    }
    setReplay((r) => r && { ...r, status: "done", stage: "Investigation Complete", memory: active.memory });
    setReplaying(false);
  };

  const stopReplay = () => {
    replayCancel.current = true;
    setReplaying(false);
    setReplay(null);
  };

  const shown = replay || active;
  const pinned = history.filter((h) => h.pinned);

  return (
    <main className="mx-auto max-w-[1500px] px-4 pb-16 pt-24">
      {/* Header */}
      <div className="mb-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href={`/repository/${repoId}`} className="text-sm text-muted hover:text-ink">
            Back to dashboard
          </Link>
          <span className="text-line">/</span>
          <span className="font-mono text-sm">{repo?.full_name || "…"}</span>
        </div>
        <button
          onClick={start}
          disabled={starting}
          className="rounded-pill bg-accent px-5 py-2.5 text-sm font-medium text-paper shadow-soft transition-transform hover:-translate-y-0.5 disabled:opacity-60"
        >
          {starting ? "Starting…" : "New investigation"}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr_320px]">
        {/* LEFT SIDEBAR */}
        <aside className="space-y-4">
          <SidebarGroup title="Investigation history">
            {history.length === 0 && <Empty>No investigations yet.</Empty>}
            {history.map((h) => (
              <button
                key={h.id}
                onClick={() => openInvestigation(h.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                  active?.id === h.id ? "bg-ink text-paper" : "hover:bg-canvas"
                }`}
              >
                <span className="truncate">#{h.id} · {new Date(h.created_at).toLocaleDateString()}</span>
                <StatusDot status={h.status} />
              </button>
            ))}
          </SidebarGroup>

          <SidebarGroup title="Pinned reports">
            {pinned.length === 0 && <Empty>Pin an investigation to save it.</Empty>}
            {pinned.map((h) => (
              <button key={h.id} onClick={() => openInvestigation(h.id)} className="block w-full truncate rounded-xl px-3 py-2 text-left text-xs hover:bg-canvas">
                #{h.id} {h.title}
              </button>
            ))}
          </SidebarGroup>

          <SidebarGroup title="Saved playbooks">
            {playbooks.length === 0 && <Empty>Generated during investigation.</Empty>}
            {playbooks.map((p) => (
              <Link key={p.id} href={`/repository/${repoId}?tab=Playbooks`} className="block truncate rounded-xl px-3 py-2 text-xs text-muted hover:bg-canvas hover:text-ink">
                {p.title}
              </Link>
            ))}
          </SidebarGroup>
        </aside>

        {/* CENTER */}
        <section className="min-h-[70vh] rounded-card hairline bg-paper/60 p-5">
          <div className="mb-4 flex items-center gap-1 rounded-pill hairline bg-paper p-1 w-fit">
            {(["investigation", "chat"] as CenterTab[]).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`rounded-pill px-4 py-1.5 text-sm capitalize transition-colors ${
                  tab === t ? "bg-ink text-paper" : "text-muted hover:text-ink"
                }`}
              >
                {t === "chat" ? "Ask AI" : "Investigation"}
              </button>
            ))}
          </div>

          {tab === "chat" ? (
            <div className="h-[68vh]"><AIChat repoId={repoId} /></div>
          ) : !shown ? (
            <EmptyState onStart={start} starting={starting} repo={repo} />
          ) : (
            <div className="space-y-6">
              <LiveTimeline
                inv={shown}
                replaying={replaying}
                onPin={async () => {
                  if (!active) return;
                  await platform.pinInvestigation(active.id);
                  openInvestigation(active.id);
                  platform.listInvestigations(repoId).then(setHistory).catch(() => {});
                }}
                onReplay={startReplay}
                onStopReplay={stopReplay}
              />
              <AnimatePresence>
                {shown.memory && (
                  <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                    <EngineeringMemory memory={shown.memory} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </section>

        {/* RIGHT — repository context */}
        <aside className="space-y-4">
          <div className="rounded-card hairline bg-paper p-5 shadow-soft">
            <div className="flex items-center gap-4">
              {repo && <ScoreRing score={repo.security_score} size={72} />}
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-widest text-muted">Repository</p>
                <p className="truncate font-mono text-sm">{repo?.full_name}</p>
                <p className="text-xs text-muted">{repo?.primary_language}</p>
              </div>
            </div>
          </div>

          <ContextPanel title="Dependencies" value={depCount} />
          <div className="rounded-card hairline bg-paper p-5 shadow-soft">
            <p className="mb-3 text-[11px] uppercase tracking-widest text-muted">Recent CVEs</p>
            <div className="space-y-2">
              {cves.slice(0, 6).map((c) => (
                <Link key={c.id} href={`/vulnerability/${c.id}`} className="block truncate font-mono text-xs text-muted hover:text-ink">
                  {c.identifier} · {c.severity}
                </Link>
              ))}
              {cves.length === 0 && <Empty>No advisories.</Empty>}
            </div>
          </div>
          <div className="rounded-card hairline bg-paper p-5 shadow-soft">
            <p className="mb-3 text-[11px] uppercase tracking-widest text-muted">Open PRs</p>
            <div className="space-y-2">
              {prs.map((p) => (
                <a key={p.number} href={p.url} target="_blank" rel="noreferrer" className="block truncate text-xs text-muted hover:text-ink">
                  #{p.number} {p.title}
                </a>
              ))}
              {prs.length === 0 && <Empty>No open PRs.</Empty>}
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}

function LiveTimeline({
  inv,
  onPin,
  onReplay,
  onStopReplay,
  replaying,
}: {
  inv: Investigation;
  onPin: () => void;
  onReplay: () => void;
  onStopReplay: () => void;
  replaying: boolean;
}) {
  const steps = inv.steps || [];
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-muted">
            {replaying ? "Replaying investigation" : "Live investigation"}
          </p>
          <h2 className="font-display text-2xl tracking-tight">
            {inv.status === "done" ? "Investigation complete" : inv.status === "failed" ? "Investigation failed" : replaying ? "Replaying…" : "Investigating…"}
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-display text-2xl tracking-tightest">{Math.round(inv.progress * 100)}%</span>
          {inv.status === "done" && !replaying && (
            <>
              <button onClick={onReplay} className="rounded-pill bg-ink px-3 py-1.5 text-xs font-medium text-paper transition-transform hover:-translate-y-0.5">
                Replay investigation
              </button>
              <button onClick={onPin} className="rounded-pill hairline px-3 py-1.5 text-xs hover:bg-canvas">
                {inv.pinned ? "Unpin" : "Pin report"}
              </button>
            </>
          )}
          {replaying && (
            <button onClick={onStopReplay} className="rounded-pill hairline px-3 py-1.5 text-xs hover:bg-canvas">
              Stop
            </button>
          )}
        </div>
      </div>
      {inv.error && <div className="mb-3 rounded-xl bg-severity-critical/10 p-3 text-sm text-severity-critical">{inv.error}</div>}
      <ol className="space-y-1">
        {steps.map((s, i) => (
          <motion.li
            key={s.order}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.02 }}
            className="flex items-start gap-3 rounded-xl px-3 py-2"
            style={{ background: s.status === "running" ? "#FFF1EA" : "transparent" }}
          >
            <span className="mt-0.5">
              {s.status === "done" ? (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-severity-low/15">
                  <svg width="11" height="11" viewBox="0 0 12 12" fill="none"><path d="M2 6.5 4.5 9 10 3" stroke="#4C9A5A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </span>
              ) : s.status === "running" ? (
                <motion.span className="block h-5 w-5 rounded-full border-2 border-accent border-t-transparent" animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }} />
              ) : (
                <span className="block h-5 w-5 rounded-full border border-line" />
              )}
            </span>
            <div className="flex-1">
              <p className={`text-sm ${s.status === "pending" ? "text-muted" : s.status === "running" ? "font-medium text-accent" : ""}`}>
                {s.name}
                {s.status === "done" && <span className="ml-2 text-xs text-severity-low">Completed</span>}
              </p>
              {s.detail && s.status === "done" && (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="mt-1 whitespace-pre-line rounded-lg bg-canvas/60 px-3 py-2 font-mono text-[11px] leading-relaxed text-muted"
                >
                  {s.detail}
                </motion.p>
              )}
            </div>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

function EmptyState({ onStart, starting, repo }: { onStart: () => void; starting: boolean; repo: Repository | null }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-[18px] bg-ink text-paper">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none"><path d="M12 2 4 5v6c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V5l-8-3Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><circle cx="12" cy="10.5" r="2.4" fill="#FF6A2B"/></svg>
      </div>
      <h2 className="display text-3xl">Start an AI investigation</h2>
      <p className="mt-3 max-w-md text-muted">
        Sentinel will read {repo?.full_name || "this repository"}, cross-reference OSV,
        NVD and MITRE CWE, rank the risk, and write a durable engineering memory.
      </p>
      <button
        onClick={onStart}
        disabled={starting}
        className="mt-8 rounded-pill bg-accent px-8 py-3.5 text-base font-medium text-paper shadow-lift transition-transform hover:-translate-y-0.5 disabled:opacity-60"
      >
        {starting ? "Starting…" : "Start AI Investigation"}
      </button>
    </div>
  );
}

function SidebarGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-card hairline bg-paper p-3 shadow-soft">
      <p className="px-2 pb-2 pt-1 text-[11px] font-medium uppercase tracking-widest text-muted">{title}</p>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function ContextPanel({ title, value }: { title: string; value: number }) {
  return (
    <div className="rounded-card hairline bg-paper p-5 shadow-soft">
      <p className="text-[11px] uppercase tracking-widest text-muted">{title}</p>
      <p className="mt-1 font-display text-3xl tracking-tightest">{value}</p>
    </div>
  );
}

function StatusDot({ status }: { status: string }) {
  const c = status === "done" ? "#4C9A5A" : status === "failed" ? "#D6203A" : "#FF6A2B";
  return <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: c }} />;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-2 py-1.5 text-xs text-muted">{children}</p>;
}
