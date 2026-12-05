"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function GuideActions({ slug, markdown, appName }: { slug: string; markdown: string; appName: string }) {
  const router = useRouter();
  const [copied, setCopied] = useState<"link" | "md" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function copy(kind: "link" | "md") {
    const text = kind === "link" ? `${window.location.origin}/guides/${slug}` : markdown;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setError("Clipboard unavailable — use Download instead.");
    }
  }
  function download() {
    const blob = new Blob([markdown], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${slug}-oauth-guide.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  async function refresh() {
    if (!confirm(`Re-research ${appName} with the live AI agent? A new guide version is created; this version stays available at its current link.`)) return;
    setRefreshing(true);
    setError(null);
    const res = await fetch(`/api/guides/${slug}/refresh`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Refresh failed");
      setRefreshing(false);
      return;
    }
    router.push(data.researchUrl);
  }

  const btn = "text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50";
  return (
    <div className="no-print flex flex-col items-start gap-1 sm:items-end">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[13px]">
        <button type="button" className={btn} onClick={() => copy("link")}>{copied === "link" ? "Copied" : "Copy link"}</button>
        <button type="button" className={btn} onClick={() => copy("md")}>{copied === "md" ? "Copied" : "Copy Markdown"}</button>
        <button type="button" className={btn} onClick={download}>Download .md</button>
        <button type="button" className={btn} onClick={() => window.print()}>Print</button>
        <button type="button" className={btn} onClick={refresh} disabled={refreshing}>{refreshing ? "Starting…" : "Refresh"}</button>
      </div>
      {error && <p role="alert" className="text-xs text-bad">{error}</p>}
    </div>
  );
}
