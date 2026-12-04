"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AppCard } from "@/components/app-card";
import type { AppListItem } from "@/lib/db/repo";

const toMinutes = (e: AppListItem["activeEffort"]) => {
  const mult = { minutes: 1, hours: 60, days: 480, weeks: 2400, months: 9600 }[e.unit] ?? 1;
  return (e.max ?? e.min ?? Infinity) * mult;
};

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

  const select = "h-9 rounded-md border bg-background px-2 text-sm";
  return (
    <div className="mt-6">
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or category" aria-label="Search apps" className="h-9 min-w-56 flex-1 rounded-md border bg-background px-3 text-sm" />
        <select aria-label="Difficulty" className={select} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
          <option value="all">All difficulties</option>
          {["Easy", "Moderate", "Hard", "Very hard", "Incomplete"].map((d) => <option key={d}>{d}</option>)}
        </select>
        <select aria-label="Approval" className={select} value={approval} onChange={(e) => setApproval(e.target.value)}>
          <option value="all">Any approval</option>
          <option value="no">No approval needed</option>
          <option value="conditional">Conditional approval</option>
          <option value="yes">Approval required</option>
          <option value="unknown">Unknown</option>
        </select>
        <select aria-label="Evidence coverage" className={select} value={coverage} onChange={(e) => setCoverage(e.target.value)}>
          <option value="all">Any evidence coverage</option>
          <option value="high">≥ 80% evidence coverage</option>
          <option value="low">&lt; 80% evidence coverage</option>
        </select>
        <select aria-label="Category" className={select} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="all">All categories</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="Sort" className={select} value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="name">Sort: name</option>
          <option value="verified">Sort: recently verified</option>
          <option value="effort">Sort: setup effort</option>
        </select>
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((a) => <AppCard key={a.appSlug} app={a} />)}
      </div>
      {shown.length === 0 && (
        <div className="mt-6 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No guides match these filters. <Link href="/" className="text-primary hover:underline">Research a new app →</Link>
        </div>
      )}
    </div>
  );
}
