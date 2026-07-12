"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { platform } from "@/lib/api";

const SUGGESTIONS = [
  "What should we fix first?",
  "Which dependency worries you most?",
  "Which upgrade removes the most vulnerabilities?",
  "Which files are security sensitive?",
  "Summarize repository security in one minute.",
];

interface Msg {
  role: "user" | "assistant";
  content: string;
  provider?: string;
}

export function AIChat({ repoId }: { repoId: number }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const sessionRef = useRef<string | undefined>(undefined);
  const scrollRef = useRef<HTMLDivElement>(null);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", content: q }]);
    setBusy(true);
    try {
      const res = await platform.chat(repoId, q, sessionRef.current);
      sessionRef.current = res.session_id;
      setMessages((m) => [...m, { role: "assistant", content: res.answer, provider: res.provider }]);
    } catch (e: any) {
      setMessages((m) => [...m, { role: "assistant", content: `Error: ${e.message}` }]);
    } finally {
      setBusy(false);
      setTimeout(() => scrollRef.current?.scrollTo({ top: 9e9, behavior: "smooth" }), 50);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto pr-1">
        {messages.length === 0 && (
          <div className="rounded-card hairline bg-paper p-5">
            <p className="text-sm font-medium">Ask about this repository</p>
            <p className="mt-1 text-sm text-muted">
              Grounded in the collected data only — never invented.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="rounded-pill hairline bg-canvas px-3 py-1.5 text-xs text-muted transition-colors hover:text-ink"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                m.role === "user"
                  ? "bg-ink text-paper"
                  : "hairline bg-paper text-ink"
              }`}
            >
              {m.content}
              {m.provider && (
                <span className="mt-1 block text-[10px] uppercase tracking-widest text-muted">
                  {m.provider}
                </span>
              )}
            </div>
          </motion.div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-sm text-muted">
            <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
            thinking…
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2 rounded-pill hairline bg-paper p-1.5">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send(input)}
          placeholder="Ask a question…"
          className="w-full bg-transparent px-3 py-1.5 text-sm outline-none placeholder:text-muted/60"
        />
        <button
          onClick={() => send(input)}
          disabled={busy}
          className="rounded-pill bg-accent px-4 py-1.5 text-sm font-medium text-paper disabled:opacity-50"
        >
          Send
        </button>
      </div>
    </div>
  );
}
