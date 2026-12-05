"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Loader2, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

type KnownApp = { appSlug: string; name: string; websiteUrl: string | null };

const DISTRIBUTIONS = [
  { value: "public", label: "Public multi-user app" },
  { value: "internal", label: "Internal / personal testing" },
  { value: "marketplace", label: "Marketplace listing" },
] as const;

export function SearchBar({ apps, autoFocus }: { apps: KnownApp[]; autoFocus?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [useCase, setUseCase] = useState("");
  const [distribution, setDistribution] = useState<(typeof DISTRIBUTIONS)[number]["value"]>("public");
  const [perms, setPerms] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return apps.filter((a) => a.name.toLowerCase().includes(t) || a.websiteUrl?.toLowerCase().includes(t)).slice(0, 5);
  }, [q, apps]);

  const customized = Boolean(useCase.trim() || perms.trim() || distribution !== "public");

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const query = q.trim();
    if (query.length < 2) return setError("Enter an application name or website.");
    // Known app and no custom context → open the existing guide directly.
    const exact = apps.find((a) => a.name.toLowerCase() === query.toLowerCase() || a.appSlug === query.toLowerCase());
    if (exact && !customized) return router.push(`/guides/${exact.appSlug}`);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          query,
          useCase: useCase.trim(),
          distributionType: distribution,
          requestedPermissions: perms.split(/[\s,]+/).map((p) => p.trim()).filter(Boolean),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      router.push(data.existingGuide ? data.guideUrl : data.researchUrl);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="w-full">
      <div className="relative flex items-center rounded-xl border bg-card shadow-sm focus-within:ring-3 focus-within:ring-ring/30">
        <Search className="ml-4 size-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search Gmail, Slack, GitHub or enter an app website..."
          aria-label="Application name or website"
          className="h-12 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground"
          maxLength={200}
        />
        <button
          type="button"
          onClick={() => setShowOptions((s) => !s)}
          className={`mr-1 hidden items-center gap-1 rounded-md px-2 py-1 text-xs sm:flex ${customized ? "text-primary" : "text-muted-foreground"} hover:bg-muted`}
          aria-expanded={showOptions}
        >
          <SlidersHorizontal className="size-3.5" /> Use case
        </button>
        <Button type="submit" size="lg" className="mr-1.5" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {busy ? "Starting…" : "Get guide"}
        </Button>
      </div>
      {matches.length > 0 && !busy && (
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {matches.map((m) => (
            <button key={m.appSlug} type="button" onClick={() => router.push(`/guides/${m.appSlug}`)} className="rounded-full border bg-card px-2.5 py-1 hover:border-primary/50">
              Open existing {m.name} guide →
            </button>
          ))}
        </div>
      )}
      <button type="button" onClick={() => setShowOptions((s) => !s)} className="mt-2 text-xs text-muted-foreground underline-offset-2 hover:underline sm:hidden">
        {showOptions ? "Hide" : "Set"} use case (optional)
      </button>
      {showOptions && (
        <div className="mt-3 grid gap-3 rounded-xl border bg-card p-4 text-left text-sm sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium">Distribution</span>
            <select value={distribution} onChange={(e) => setDistribution(e.target.value as typeof distribution)} className="h-9 rounded-md border bg-background px-2">
              {DISTRIBUTIONS.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-xs font-medium">What will your agent do? (optional)</span>
            <input value={useCase} onChange={(e) => setUseCase(e.target.value)} maxLength={300} placeholder="e.g. Triage user tasks and post weekly summaries" className="h-9 rounded-md border bg-background px-2" />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-3">
            <span className="text-xs font-medium">Intended permissions / scopes (optional, comma-separated)</span>
            <input value={perms} onChange={(e) => setPerms(e.target.value)} placeholder="e.g. read tasks, write comments" className="h-9 rounded-md border bg-background px-2 font-mono text-xs" />
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-3">
            Default if you skip this: <em>public multi-user AI agent acting on behalf of external users</em>. Requirements change with distribution and scopes, so guides are stored per context.
          </p>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </form>
  );
}
