import Link from "next/link";
import { FloatingCards } from "@/components/FloatingCards";
import { Reveal } from "@/components/Reveal";
import { StoryFlow } from "@/components/StoryFlow";
import { RecentlyInvestigated } from "@/components/RecentlyInvestigated";

const PIPELINE = [
  "Repository Cloned",
  "Reading Git History",
  "Analyzing Dependencies",
  "Checking CVEs",
  "Finding Related CWEs",
  "Generating Embeddings",
  "Building Knowledge Graph",
  "Generating AI Summary",
];

export default function Home() {
  return (
    <main className="relative overflow-hidden">
      {/* Hero */}
      <section className="relative">
        <div className="absolute inset-0 bg-radial" />
        <div className="absolute inset-0 bg-grid opacity-70" />
        <div className="relative mx-auto max-w-5xl px-6 pb-10 pt-40 text-center">
          <Reveal>
            <span className="inline-flex items-center gap-2 rounded-pill hairline bg-paper/70 px-4 py-1.5 text-xs font-medium uppercase tracking-widest text-muted backdrop-blur">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              Real public data · GitHub · OSV · NVD · CWE
            </span>
          </Reveal>

          <Reveal delay={0.05}>
            <h1 className="display mx-auto mt-8 max-w-4xl text-6xl md:text-8xl">
              Never lose
              <br />
              <span className="relative">
                security context
                <span className="absolute -bottom-2 left-0 h-3 w-full bg-accent/25" />
              </span>
              .
            </h1>
          </Reveal>

          <Reveal delay={0.12}>
            <p className="mx-auto mt-8 max-w-2xl text-lg leading-relaxed text-muted">
              Connect public repositories with real vulnerability intelligence and
              let AI remember every security decision — commits, CVEs, advisories,
              and the reasoning behind each fix.
            </p>
          </Reveal>

          <Reveal delay={0.18}>
            <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/analyze"
                className="group flex items-center gap-2 rounded-pill bg-accent px-7 py-3.5 text-base font-medium text-paper shadow-lift transition-transform hover:-translate-y-0.5"
              >
                Analyze Repository
                <span className="transition-transform group-hover:translate-x-1">→</span>
              </Link>
              <Link
                href="/repositories"
                className="rounded-pill hairline bg-paper px-7 py-3.5 text-base font-medium transition-transform hover:-translate-y-0.5"
              >
                Explore analyzed repos
              </Link>
            </div>
            <p className="mt-4 text-xs text-muted">
              Press <kbd className="rounded border border-line bg-paper px-1.5 py-0.5 font-mono">Ctrl K</kbd> to search everything semantically.
            </p>
          </Reveal>

          <StoryFlow />
        </div>

        <FloatingCards />
      </section>

      {/* Pipeline strip */}
      <section className="mx-auto max-w-6xl px-6 py-24">
        <Reveal>
          <h2 className="display text-4xl md:text-5xl">One paste. A full investigation.</h2>
          <p className="mt-4 max-w-2xl text-muted">
            Paste any public repository URL. Sentinel runs a live pipeline against
            real APIs and builds durable institutional memory.
          </p>
        </Reveal>
        <div className="mt-12 flex flex-wrap items-center gap-x-3 gap-y-4">
          {PIPELINE.map((stage, i) => (
            <Reveal key={stage} delay={i * 0.04}>
              <div className="flex items-center gap-3">
                <span className="rounded-pill hairline bg-paper px-4 py-2 text-sm shadow-soft">
                  <span className="mr-2 font-mono text-xs text-accent">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {stage}
                </span>
                {i < PIPELINE.length - 1 && <span className="text-muted">→</span>}
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Recently investigated — click straight into real analyzed repos */}
      <RecentlyInvestigated />

      {/* Value props */}
      <section className="mx-auto grid max-w-6xl gap-5 px-6 pb-32 md:grid-cols-3">
        {[
          {
            t: "Vulnerability intelligence",
            b: "Every dependency is checked against OSV.dev, NVD, GitHub Advisories and MITRE CWE — no fabricated findings, ever.",
          },
          {
            t: "Semantic memory",
            b: "Findings become embeddings. Ask “JWT vulnerability” and surface similar incidents across every repo you have analyzed.",
          },
          {
            t: "Knowledge graph",
            b: "See how packages, commits, PRs, CVEs and weaknesses connect — the institutional memory a security team forgets.",
          },
        ].map((c, i) => (
          <Reveal key={c.t} delay={i * 0.06}>
            <div className="h-full rounded-card hairline bg-paper p-7 shadow-soft transition-transform hover:-translate-y-1">
              <div className="mb-5 flex h-10 w-10 items-center justify-center rounded-[12px] bg-accent-soft font-mono text-accent">
                {String(i + 1).padStart(2, "0")}
              </div>
              <h3 className="font-display text-xl tracking-tight">{c.t}</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted">{c.b}</p>
            </div>
          </Reveal>
        ))}
      </section>

      <footer className="border-t border-line py-10 text-center text-sm text-muted">
        Sentinel — the institutional memory for security teams. Built on real public APIs.
      </footer>
    </main>
  );
}
