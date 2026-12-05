"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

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

  const field = "h-9 border-0 border-b border-input bg-transparent text-sm outline-none focus:border-accent";
  return (
    <form onSubmit={submit} className="w-full">
      <div className="flex items-stretch border border-rule bg-popover transition-shadow focus-within:shadow-[0_0_0_3px_oklch(0.56_0.17_35/0.15)]">
        <input
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="An app name or website: Gmail, Slack, calendly.com"
          aria-label="Application name or website"
          className="h-14 min-w-0 flex-1 bg-transparent px-4 text-[17px] outline-none focus-visible:outline-none"
          maxLength={200}
        />
        <button
          type="button"
          onClick={() => setShowOptions((s) => !s)}
          className={`hidden border-l px-4 text-[13px] sm:block ${customized ? "text-accent" : "text-muted-foreground"} hover:text-foreground`}
          aria-expanded={showOptions}
        >
          {customized ? "Use case set" : "Use case"}
        </button>
        <button type="submit" disabled={busy} className="bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-accent disabled:opacity-60 sm:px-7">
          {busy ? "Starting…" : "Get guide"}
        </button>
      </div>
      {matches.length > 0 && !busy && (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {matches.map((m) => (
            <button key={m.appSlug} type="button" onClick={() => router.push(`/guides/${m.appSlug}`)} className="link text-muted-foreground">
              Open the {m.name} guide
            </button>
          ))}
        </div>
      )}
      <button type="button" onClick={() => setShowOptions((s) => !s)} className="link mt-3 text-xs text-muted-foreground sm:hidden">
        {showOptions ? "Hide" : "Set"} use case (optional)
      </button>
      {showOptions && (
        <div className="mt-6 grid gap-x-8 gap-y-5 text-left text-sm sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="eyebrow">Distribution</span>
            <select value={distribution} onChange={(e) => setDistribution(e.target.value as typeof distribution)} className={field}>
              {DISTRIBUTIONS.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="eyebrow">What will your agent do?</span>
            <input value={useCase} onChange={(e) => setUseCase(e.target.value)} maxLength={300} placeholder="Triage tasks and post weekly summaries" className={field} />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-3">
            <span className="eyebrow">Permissions or scopes, comma-separated</span>
            <input value={perms} onChange={(e) => setPerms(e.target.value)} placeholder="read tasks, write comments" className={`${field} font-mono text-xs`} />
          </label>
          <p className="text-xs leading-relaxed text-muted-foreground sm:col-span-3">
            If you skip this, the guide assumes a public multi-user agent acting for external users. Requirements change with distribution and scopes, so guides are stored per context.
          </p>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
    </form>
  );
}
