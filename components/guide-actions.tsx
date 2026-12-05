"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, FileDown, Link2, Loader2, Printer, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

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

  return (
    <div className="no-print flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-1.5">
        <Button variant="outline" size="sm" onClick={() => copy("link")}>
          {copied === "link" ? <Check /> : <Link2 />} {copied === "link" ? "Copied" : "Copy link"}
        </Button>
        <Button variant="outline" size="sm" onClick={() => copy("md")}>
          {copied === "md" ? <Check /> : <Copy />} {copied === "md" ? "Copied" : "Copy Markdown"}
        </Button>
        <Button variant="outline" size="sm" onClick={download}>
          <FileDown /> .md
        </Button>
        <Button variant="outline" size="sm" onClick={() => window.print()}>
          <Printer /> Print
        </Button>
        <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
          {refreshing ? <Loader2 className="animate-spin" /> : <RefreshCw />} Refresh
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
