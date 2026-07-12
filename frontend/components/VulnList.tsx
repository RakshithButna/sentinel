"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { CVE } from "@/lib/api";
import { SeverityBadge } from "@/components/ui";

export function VulnList({ cves }: { cves: CVE[] }) {
  if (cves.length === 0)
    return (
      <div className="rounded-card hairline bg-paper p-12 text-center shadow-soft">
        <p className="text-lg font-medium">No known advisories</p>
        <p className="mt-2 text-sm text-muted">
          None of the analyzed dependencies match a public OSV/NVD advisory.
        </p>
      </div>
    );

  return (
    <div className="space-y-3">
      {cves.map((c, i) => (
        <motion.div
          key={c.id}
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: Math.min(i * 0.03, 0.3) }}
        >
          <Link
            href={`/vulnerability/${c.id}`}
            className="flex items-start gap-4 rounded-card hairline bg-paper p-5 shadow-soft transition-transform hover:-translate-y-0.5"
          >
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-sm font-medium">{c.identifier}</span>
                <SeverityBadge severity={c.severity} />
                {c.cvss_score != null && (
                  <span className="font-mono text-xs text-muted">CVSS {c.cvss_score}</span>
                )}
                {c.source && (
                  <span className="rounded-pill hairline px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted">
                    {c.source}
                  </span>
                )}
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-muted">
                {c.summary || c.details || "No summary provided by the advisory source."}
              </p>
              {c.fixed_version && (
                <p className="mt-2 text-xs text-severity-low">
                  Fixed in {c.fixed_version}
                </p>
              )}
            </div>
            <span className="text-muted">→</span>
          </Link>
        </motion.div>
      ))}
    </div>
  );
}
