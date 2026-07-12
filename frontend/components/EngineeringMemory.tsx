"use client";

import { motion } from "framer-motion";
import { EngineeringMemoryData } from "@/lib/api";

const SECTIONS: { key: string; label: string; kind?: "list" }[] = [
  { key: "what_happened", label: "What happened" },
  { key: "why_it_happened", label: "Why it happened" },
  { key: "evidence", label: "Evidence" },
  { key: "potential_root_cause", label: "Potential root cause" },
  { key: "affected_packages", label: "Affected packages", kind: "list" },
  { key: "affected_dependencies", label: "Affected dependencies", kind: "list" },
  { key: "related_cves", label: "Related CVEs", kind: "list" },
  { key: "related_cwes", label: "Related CWEs", kind: "list" },
  { key: "recommended_fix", label: "Recommended fix" },
  { key: "recommended_upgrade_order", label: "Recommended upgrade order", kind: "list" },
  { key: "long_term_prevention", label: "Long-term prevention" },
  { key: "engineering_policy_recommendation", label: "Engineering policy recommendation" },
  { key: "testing_recommendations", label: "Testing recommendations" },
  { key: "rollback_strategy", label: "Rollback strategy" },
  { key: "lessons_learned", label: "Lessons learned" },
];

function asList(v: string | string[] | undefined): string[] {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}

function Value({ value }: { value: string | string[] | undefined }) {
  if (value === undefined || value === null || (Array.isArray(value) && value.length === 0))
    return <p className="text-sm text-muted">Not enough data.</p>;
  if (Array.isArray(value)) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {value.map((v, i) => (
          <span key={i} className="rounded-pill hairline bg-canvas px-2.5 py-1 font-mono text-xs">
            {v}
          </span>
        ))}
      </div>
    );
  }
  return <p className="text-sm leading-relaxed">{value}</p>;
}

export function EngineeringMemory({ memory }: { memory: EngineeringMemoryData }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-accent/30 bg-accent-soft p-5">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-widest text-accent">
            Engineering Memory
          </p>
          <h3 className="mt-1 font-display text-xl tracking-tight">{memory.title}</h3>
        </div>
        <div className="text-right">
          <div className="font-display text-3xl tracking-tightest">{Math.round(memory.confidence)}%</div>
          <div className="text-[10px] uppercase tracking-widest text-muted">
            confidence · {memory.provider}
          </div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {SECTIONS.map((s, i) =>
          memory.sections[s.key] !== undefined ? (
            <motion.div
              key={s.key}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.03, 0.4) }}
              className="rounded-card hairline bg-paper p-5 shadow-soft"
            >
              <p className="mb-2 text-[11px] font-medium uppercase tracking-widest text-muted">
                {s.label}
              </p>
              <Value value={memory.sections[s.key]} />
            </motion.div>
          ) : null
        )}
      </div>
    </div>
  );
}
