"use client";

import { motion } from "framer-motion";

const STORY = [
  "Paste any GitHub repository.",
  "We investigate every dependency.",
  "We connect vulnerabilities to their root causes.",
  "We explain why they matter.",
  "We remember every security decision.",
];

export function StoryFlow() {
  return (
    <div className="mx-auto mt-16 max-w-xl">
      <ol className="relative space-y-3 text-left">
        <span className="absolute left-[15px] top-3 bottom-3 w-px bg-line" aria-hidden />
        {STORY.map((line, i) => (
          <motion.li
            key={line}
            initial={{ opacity: 0, x: -12 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.15 + i * 0.35, duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
            className="relative flex items-center gap-4"
          >
            <motion.span
              initial={{ scale: 0 }}
              whileInView={{ scale: 1 }}
              viewport={{ once: true }}
              transition={{ delay: 0.15 + i * 0.35, type: "spring", stiffness: 300, damping: 18 }}
              className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper hairline"
            >
              <span className="h-2 w-2 rounded-full" style={{ background: i === STORY.length - 1 ? "#FF6A2B" : "#0E0E0C" }} />
            </motion.span>
            <span className={`text-lg ${i === STORY.length - 1 ? "font-medium" : "text-muted"}`}>
              {line}
            </span>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}
