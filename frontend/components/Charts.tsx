"use client";

import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CVE, Dependency, Repository, severityColor } from "@/lib/api";

const AXIS = { fontSize: 11, fill: "#6B6862" };

export function SeverityDonut({ cves }: { cves: CVE[] }) {
  const counts: Record<string, number> = {};
  cves.forEach((c) => {
    const s = (c.severity || "UNKNOWN").toUpperCase();
    counts[s] = (counts[s] || 0) + 1;
  });
  const data = Object.entries(counts).map(([name, value]) => ({ name, value }));
  if (data.length === 0) return <Empty label="No advisories found" />;

  return (
    <ResponsiveContainer width="100%" height={200}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={3}>
          {data.map((d) => (
            <Cell key={d.name} fill={severityColor(d.name)} stroke="none" />
          ))}
        </Pie>
        <Tooltip contentStyle={tooltipStyle} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function LanguagesBar({ repo }: { repo: Repository }) {
  const langs = repo.languages || {};
  const total = Object.values(langs).reduce((a, b) => a + b, 0) || 1;
  const data = Object.entries(langs)
    .map(([name, bytes]) => ({ name, value: Math.round((bytes / total) * 100) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
  if (data.length === 0) return <Empty label="No language data" />;

  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} layout="vertical" margin={{ left: 10, right: 20 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="name" tick={AXIS} width={90} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v}%`, "share"]} />
        <Bar dataKey="value" radius={[0, 6, 6, 0]} fill="#0E0E0C" barSize={16} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TopPackagesBar({ deps }: { deps: Dependency[] }) {
  const data = deps
    .filter((d) => d.vulnerabilities > 0)
    .slice(0, 7)
    .map((d) => ({ name: d.name.length > 18 ? d.name.slice(0, 17) + "…" : d.name, value: d.vulnerabilities }));
  if (data.length === 0) return <Empty label="No vulnerable packages" />;

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} layout="vertical" margin={{ left: 10, right: 20 }}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="name" tick={AXIS} width={130} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v}`, "advisories"]} />
        <Bar dataKey="value" radius={[0, 6, 6, 0]} fill="#FF6A2B" barSize={16} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RiskOverTime({ cves }: { cves: CVE[] }) {
  const byYear: Record<string, number> = {};
  cves.forEach((c) => {
    if (!c.published_at) return;
    const y = new Date(c.published_at).getFullYear().toString();
    byYear[y] = (byYear[y] || 0) + 1;
  });
  const data = Object.entries(byYear)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => ({ name, value }));
  if (data.length === 0) return <Empty label="No dated advisories" />;

  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ left: -20, right: 10 }}>
        <XAxis dataKey="name" tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v}`, "advisories"]} />
        <Bar dataKey="value" radius={[6, 6, 0, 0]} fill="#0E0E0C" barSize={26} />
      </BarChart>
    </ResponsiveContainer>
  );
}

const tooltipStyle = {
  borderRadius: 12,
  border: "1px solid #E4E0D8",
  fontSize: 12,
  boxShadow: "0 12px 40px rgba(14,14,12,0.10)",
};

function Empty({ label }: { label: string }) {
  return (
    <div className="flex h-[200px] items-center justify-center text-sm text-muted">{label}</div>
  );
}
