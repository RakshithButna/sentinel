"use client";

import { motion } from "framer-motion";

const SECTIONS: { key: string; label: string }[] = [
  { key: "overview", label: "Repository overview" },
  { key: "security_posture", label: "Security posture" },
  { key: "architecture", label: "Architecture overview" },
  { key: "authentication", label: "Authentication methods" },
  { key: "secrets", label: "Secrets" },
  { key: "dependency_risks", label: "Dependency risks" },
];

export function AISummary({ summary }: { summary: Record<string, any> | null }) {
  if (!summary)
    return (
      <p className="py-12 text-center text-sm text-muted">
        No AI summary available for this repository.
      </p>
    );

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <span className="rounded-pill bg-accent-soft px-3 py-1 text-xs font-medium text-accent">
          AI security assessment
        </span>
        {summary._provider && (
          <span className="font-mono text-xs text-muted">via {summary._provider}</span>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {SECTIONS.map((s, i) =>
          summary[s.key] ? (
            <motion.div
              key={s.key}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.05 }}
              className="rounded-card hairline bg-paper p-5 shadow-soft"
            >
              <p className="text-[11px] font-medium uppercase tracking-widest text-muted">
                {s.label}
              </p>
              <p className="mt-2 text-sm leading-relaxed">{summary[s.key]}</p>
            </motion.div>
          ) : null
        )}
      </div>

      {Array.isArray(summary.sensitive_files) && summary.sensitive_files.length > 0 && (
        <div className="rounded-card hairline bg-paper p-5 shadow-soft">
          <p className="text-[11px] font-medium uppercase tracking-widest text-muted">
            Most security-sensitive files
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {summary.sensitive_files.map((f: string) => (
              <span key={f} className="rounded-pill hairline px-3 py-1 font-mono text-xs">
                {f}
              </span>
            ))}
          </div>
        </div>
      )}

      {Array.isArray(summary.recommendations) && summary.recommendations.length > 0 && (
        <div className="rounded-card border border-accent/30 bg-accent-soft p-5">
          <p className="text-[11px] font-medium uppercase tracking-widest text-accent">
            Recommended improvements
          </p>
          <ul className="mt-3 space-y-2">
            {summary.recommendations.map((r: string, i: number) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="text-accent">→</span>
                {r}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
