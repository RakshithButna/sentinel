"use client";

import { motion } from "framer-motion";
import { Job } from "@/lib/api";

const FALLBACK_STAGES = [
  "Repository Cloned",
  "Reading Git History",
  "Analyzing Dependencies",
  "Checking CVEs",
  "Finding Related CWEs",
  "Generating Embeddings",
  "Searching Similar Findings",
  "Building Knowledge Graph",
  "Generating AI Summary",
  "Done",
];

export function Pipeline({ job }: { job: Job | null }) {
  const stages =
    job?.stages && job.stages.length
      ? job.stages
      : FALLBACK_STAGES.map((name) => ({ name, status: "pending" as const }));

  return (
    <div className="relative">
      <div className="absolute left-[15px] top-2 bottom-2 w-px bg-line" />
      <ol className="space-y-1">
        {stages.map((s, i) => (
          <motion.li
            key={s.name}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.03 }}
            className="relative flex items-center gap-4 rounded-2xl px-3 py-2.5"
            style={{ background: s.status === "running" ? "#FFF1EA" : "transparent" }}
          >
            <StageDot status={s.status} />
            <span
              className={`text-sm ${
                s.status === "done"
                  ? "text-ink"
                  : s.status === "running"
                  ? "font-medium text-accent"
                  : "text-muted"
              }`}
            >
              {s.name}
            </span>
            {s.status === "running" && (
              <span className="ml-auto font-mono text-xs text-accent">working…</span>
            )}
            {s.status === "done" && <span className="ml-auto text-xs text-severity-low">done</span>}
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

function StageDot({ status }: { status: string }) {
  if (status === "running") {
    return (
      <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full bg-paper ring-1 ring-accent">
        <motion.span
          className="h-2.5 w-2.5 rounded-full bg-accent"
          animate={{ scale: [1, 1.6, 1], opacity: [1, 0.5, 1] }}
          transition={{ duration: 1.1, repeat: Infinity }}
        />
      </span>
    );
  }
  if (status === "done") {
    return (
      <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full bg-severity-low/15 ring-1 ring-severity-low/40">
        <span className="h-2 w-2 rounded-full bg-severity-low" />
      </span>
    );
  }
  return (
    <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full bg-paper ring-1 ring-line">
      <span className="h-2 w-2 rounded-full bg-line" />
    </span>
  );
}
