"use client";

import { motion } from "framer-motion";
import { TimelineEvent, severityColor } from "@/lib/api";

const KIND_LABEL: Record<string, string> = {
  repo_created: "Repository created",
  dependency: "Dependency added",
  vulnerability: "Vulnerability published",
  issue: "Issue created",
  pr: "PR created",
  pr_merged: "PR merged",
  commit: "Security commit",
  release: "Version released",
};

export function Timeline({ events }: { events: TimelineEvent[] }) {
  if (events.length === 0)
    return <p className="py-12 text-center text-sm text-muted">No timeline events yet.</p>;

  return (
    <div className="relative pl-8">
      <div className="absolute left-[11px] top-1 bottom-1 w-px bg-line" />
      <ol className="space-y-6">
        {events.map((e, i) => {
          const color = e.kind === "vulnerability" ? severityColor(e.severity) : "#0E0E0C";
          return (
            <motion.li
              key={i}
              initial={{ opacity: 0, x: -10 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ delay: Math.min(i * 0.03, 0.3) }}
              className="relative"
            >
              <span
                className="absolute -left-[29px] top-1 h-4 w-4 rounded-full ring-4 ring-canvas"
                style={{ backgroundColor: color }}
              />
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium uppercase tracking-widest text-muted">
                  {KIND_LABEL[e.kind] || e.kind}
                </span>
                {e.date && (
                  <span className="font-mono text-xs text-muted">
                    {new Date(e.date).toLocaleDateString()}
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm">
                {e.url ? (
                  <a href={e.url} target="_blank" rel="noreferrer" className="hover:text-accent">
                    {e.title}
                  </a>
                ) : (
                  e.title
                )}
              </p>
            </motion.li>
          );
        })}
      </ol>
    </div>
  );
}
