"use client";

import { motion } from "framer-motion";

const CARDS = [
  {
    tag: "Recent CVE",
    title: "OSV + NVD advisories",
    body: "Every dependency checked against live vulnerability databases",
    accent: "#D6203A",
    x: "-8%",
    y: "6%",
    delay: 0,
  },
  {
    tag: "Recent Commit",
    title: "Security-flagged history",
    body: "Real git commits classified for security relevance",
    accent: "#0E0E0C",
    x: "62%",
    y: "-4%",
    delay: 0.1,
  },
  {
    tag: "Related PR",
    title: "Linked pull requests",
    body: "Fixes traced from advisories back to merged PRs",
    accent: "#4C9A5A",
    x: "70%",
    y: "48%",
    delay: 0.2,
  },
  {
    tag: "AI Investigation",
    title: "Root cause & fix",
    body: "CWE-derived analysis grounded in the real advisory",
    accent: "#FF6A2B",
    x: "-4%",
    y: "56%",
    delay: 0.3,
  },
  {
    tag: "Knowledge Graph",
    title: "Packages → CWEs",
    body: "Weaknesses linked across the whole dependency tree",
    accent: "#E0A100",
    x: "32%",
    y: "72%",
    delay: 0.4,
  },
];

export function FloatingCards() {
  return (
    <div className="relative mx-auto mt-20 h-[420px] w-full max-w-4xl">
      {CARDS.map((c, i) => (
        <motion.div
          key={c.title}
          className="absolute w-64 rounded-card hairline bg-paper/90 p-4 shadow-soft backdrop-blur"
          style={{ left: c.x, top: c.y }}
          initial={{ opacity: 0, y: 30, rotate: i % 2 ? 2 : -2 }}
          animate={{
            opacity: 1,
            y: [0, i % 2 ? -10 : -16, 0],
            rotate: i % 2 ? 1.5 : -1.5,
          }}
          transition={{
            opacity: { duration: 0.6, delay: c.delay },
            y: { duration: 6 + i, repeat: Infinity, ease: "easeInOut", delay: c.delay },
            rotate: { duration: 8, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" },
          }}
          whileHover={{ scale: 1.04, zIndex: 20 }}
        >
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.accent }} />
            <span className="text-[11px] font-medium uppercase tracking-widest text-muted">
              {c.tag}
            </span>
          </div>
          <p className="mt-2 font-mono text-sm font-medium">{c.title}</p>
          <p className="mt-1 text-xs leading-snug text-muted">{c.body}</p>
        </motion.div>
      ))}
    </div>
  );
}
