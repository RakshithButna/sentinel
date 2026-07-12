"use client";

import { useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  Edge,
  Node,
  ReactFlow,
} from "@xyflow/react";
import { GraphData } from "@/lib/api";

const NODE_STYLE: Record<string, { bg: string; color: string }> = {
  repository: { bg: "#0E0E0C", color: "#fff" },
  package: { bg: "#FFF1EA", color: "#B4451C" },
  cve: { bg: "#FDE7EB", color: "#D6203A" },
  cwe: { bg: "#FBF2D6", color: "#9A7100" },
  pr: { bg: "#E8F3EB", color: "#357A46" },
  commit: { bg: "#EFEDE7", color: "#0E0E0C" },
  issue: { bg: "#EFEDE7", color: "#0E0E0C" },
};

export function KnowledgeGraph({ data }: { data: GraphData }) {
  const [selected, setSelected] = useState<GraphData["nodes"][0] | null>(null);
  const [query, setQuery] = useState("");
  const rf = useRef<any>(null);

  const { nodes, edges } = useMemo(() => {
    // Radial-ish layout grouped by type.
    const groups: Record<string, GraphData["nodes"]> = {};
    data.nodes.forEach((n) => {
      (groups[n.type] ||= []).push(n);
    });
    const typeOrder = ["repository", "package", "cve", "cwe", "pr", "issue", "commit"];
    const nodes: Node[] = [];
    let col = 0;
    let idx = 0;
    const q = query.trim().toLowerCase();
    typeOrder.forEach((type) => {
      const list = groups[type] || [];
      list.forEach((n, row) => {
        const style = NODE_STYLE[n.type] || NODE_STYLE.commit;
        const matches = !q || n.label.toLowerCase().includes(q) || n.type.includes(q);
        // Entrance animation for all; pulse for CVE nodes (risk); dim non-matches.
        const cls = [
          "rf-node-in",
          n.type === "cve" ? "rf-node-pulse" : "",
          !matches ? "rf-node-dim" : "",
        ]
          .filter(Boolean)
          .join(" ");
        nodes.push({
          id: n.id,
          position: { x: col * 260, y: row * 78 + (type === "repository" ? 200 : 0) },
          data: { label: n.label, raw: n },
          className: cls,
          style: {
            background: style.bg,
            color: style.color,
            border: "1px solid rgba(14,14,12,0.10)",
            borderRadius: 14,
            padding: "8px 12px",
            fontSize: 12,
            fontFamily: "var(--font-mono)",
            maxWidth: 220,
            animationDelay: `${Math.min(idx++ * 0.015, 1.2)}s`,
          },
        });
      });
      if (list.length) col += 1;
    });

    const edges: Edge[] = data.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.relation,
      animated: e.relation === "fixes",
      labelStyle: { fontSize: 10, fill: "#6B6862" },
      style: { stroke: "#CFC9BD" },
    }));
    return { nodes, edges };
  }, [data, query]);

  return (
    <div className="relative h-[560px] overflow-hidden rounded-card hairline bg-paper">
      {/* Search (Feature 8) */}
      <div className="absolute left-4 top-4 z-10 w-64">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search nodes — package, CVE, CWE…"
          className="w-full rounded-pill hairline bg-paper/95 px-4 py-2 text-xs shadow-soft outline-none backdrop-blur placeholder:text-muted/60"
        />
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        proOptions={{ hideAttribution: true }}
        onInit={(inst) => (rf.current = inst)}
        onNodeClick={(_, node) => {
          setSelected((node.data as any).raw);
          rf.current?.setCenter(node.position.x + 90, node.position.y + 20, { zoom: 1.5, duration: 600 });
        }}
        minZoom={0.2}
      >
        <Background color="#E4E0D8" gap={22} />
        <Controls showInteractive={false} />
      </ReactFlow>

      {selected && (
        <div className="absolute right-4 top-4 w-72 rounded-card hairline bg-paper/95 p-5 shadow-lift backdrop-blur">
          <div className="flex items-center justify-between">
            <span className="rounded-pill bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-accent">
              {selected.type}
            </span>
            <button
              onClick={() => setSelected(null)}
              aria-label="Close panel"
              className="text-muted hover:text-ink"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path
                  d="M3 3l8 8M11 3l-8 8"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
          <p className="mt-3 break-words font-mono text-sm">{selected.label}</p>
          {selected.meta && Object.keys(selected.meta).length > 0 && (
            <dl className="mt-4 space-y-1.5 text-xs">
              {Object.entries(selected.meta).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-muted">{k}</dt>
                  <dd className="truncate text-right">{String(v)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}
