"use client";

import Link from "next/link";
import { motion } from "framer-motion";

export function TopBar() {
  return (
    <motion.header
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
      className="fixed inset-x-0 top-0 z-40"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-ink text-paper">
            <SentinelMark />
          </span>
          <span className="font-display text-lg tracking-tightest">Sentinel</span>
        </Link>

        <nav className="hidden items-center gap-1 rounded-pill hairline bg-paper/70 px-1.5 py-1.5 backdrop-blur md:flex">
          <NavLink href="/repositories">Repositories</NavLink>
          <NavLink href="/search">Search</NavLink>
          <NavLink href="/compare">Compare</NavLink>
          <a
            className="rounded-pill px-4 py-1.5 text-sm text-muted transition-colors hover:text-ink"
            href="http://localhost:8000/docs"
            target="_blank"
            rel="noreferrer"
          >
            API
          </a>
        </nav>

        <Link
          href="/analyze"
          className="group flex items-center gap-2 rounded-pill bg-ink px-5 py-2.5 text-sm font-medium text-paper shadow-soft transition-transform hover:-translate-y-0.5"
        >
          Analyze Repository
          <span className="transition-transform group-hover:translate-x-0.5">→</span>
        </Link>
      </div>
    </motion.header>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="rounded-pill px-4 py-1.5 text-sm text-muted transition-colors hover:bg-canvas hover:text-ink"
    >
      {children}
    </Link>
  );
}

function SentinelMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path
        d="M8 1.5 2.5 3.8v4.1c0 3.2 2.3 5.4 5.5 6.6 3.2-1.2 5.5-3.4 5.5-6.6V3.8L8 1.5Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="7" r="1.6" fill="#FF6A2B" />
    </svg>
  );
}
