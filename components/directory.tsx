"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AppTable } from "@/components/app-card";
import type { AppListItem } from "@/lib/db/repo";

const toMinutes = (e: AppListItem["activeEffort"]) => {
  const mult = { minutes: 1, hours: 60, days: 480, weeks: 2400, months: 9600 }[e.unit] ?? 1;
  return (e.max ?? e.min ?? Infinity) * mult;
};

function Filter({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="eyebrow">{label}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-8 border-0 border-b border-input bg-transparent pr-6 text-sm outline-none focus:border-accent">
        {children}
      </select>
    </label>
  );
}

export function Directory({ apps, initialDifficulty }: { apps: AppListItem[]; initialDifficulty: string }) {
  const [q, setQ] = useState("");
  const [difficulty, setDifficulty] = useState(initialDifficulty);
  const [approval, setApproval] = useState("all");
  const [coverage, setCoverage] = useState("all");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("name");
  const categories = useMemo(() => [...new Set(apps.map((a) => a.category))].sort(), [apps]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return apps
      .filter((a) => !t || a.name.toLowerCase().includes(t) || a.category.toLowerCase().includes(t))
      .filter((a) => difficulty === "all" || a.difficultyLabel === difficulty)
      .filter((a) => approval === "all" || a.approvalRequired === approval)
      .filter((a) => coverage === "all" || (coverage === "high" ? a.evidenceCoverage >= 80 : a.evidenceCoverage < 80))
      .filter((a) => category === "all" || a.category === category)
      .sort((a, b) =>
        sort === "verified" ? b.lastVerifiedAt.localeCompare(a.lastVerifiedAt) : sort === "effort" ? toMinutes(a.activeEffort) - toMinutes(b.activeEffort) : a.name.localeCompare(b.name),
      );
  }, [apps, q, difficulty, approval, coverage, category, sort]);

  return (
    <div className="mt-10">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-[minmax(0,1.5fr)_repeat(5,minmax(0,1fr))]">
        <label className="col-span-2 flex flex-col gap-1 sm:col-span-3 lg:col-span-1">
          <span className="eyebrow">Search</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or category" aria-label="Search apps" className="h-8 border-0 border-b border-input bg-transparent text-sm outline-none focus:border-accent" />
        </label>
        <Filter label="Difficulty" value={difficulty} onChange={setDifficulty}>
          <option value="all">All</option>
          {["Easy", "Moderate", "Hard", "Very hard", "Incomplete"].map((d) => <option key={d}>{d}</option>)}
        </Filter>
        <Filter label="Approval" value={approval} onChange={setApproval}>
          <option value="all">Any</option>
          <option value="no">Not needed</option>
          <option value="conditional">Conditional</option>
          <option value="yes">Required</option>
          <option value="unknown">Unknown</option>
        </Filter>
        <Filter label="Evidence" value={coverage} onChange={setCoverage}>
          <option value="all">Any</option>
          <option value="high">80% or more</option>
          <option value="low">Under 80%</option>
        </Filter>
        <Filter label="Category" value={category} onChange={setCategory}>
          <option value="all">All</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </Filter>
        <Filter label="Sort" value={sort} onChange={setSort}>
          <option value="name">Name</option>
          <option value="verified">Recently verified</option>
          <option value="effort">Setup effort</option>
        </Filter>
      </div>
      <div className="mt-10">
        {shown.length > 0 ? (
          <AppTable apps={shown} />
        ) : (
          <p className="border-t border-rule py-10 text-sm text-muted-foreground">
            No guides match these filters. <Link href="/" className="link text-foreground">Research a new app</Link>
          </p>
        )}
      </div>
    </div>
  );
}
