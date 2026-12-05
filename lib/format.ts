import type { Estimate, EvidenceStatus } from "@/lib/schemas/guide";

type Range = { min: number | null; max: number | null; unit: string };

export function formatRange(e: Range | null | undefined): string {
  if (!e) return "Unknown";
  const { min, max } = e;
  if (min === null && max === null) return "Unknown";
  const unit = (n: number | null) => (n === 1 ? e.unit.replace(/s$/, "") : e.unit);
  if (min !== null && max !== null) return min === max ? `${min} ${unit(min)}` : `${min}–${max} ${e.unit}`;
  if (min === 0) return "Unknown"; // "0+ days" carries no information
  if (min !== null) return `${min}+ ${unit(min)} (upper bound unknown)`;
  return `up to ${max} ${unit(max)}`;
}

export function isZeroWait(e: Estimate) {
  return e.min === 0 && e.max === 0;
}

export const EVIDENCE_META: Record<EvidenceStatus, { label: string; className: string; description: string }> = {
  tested: { label: "Tested", className: "text-ok", description: "Actually performed by the developer or investigation agent" },
  documented: { label: "Documented", className: "text-foreground", description: "Supported by official provider documentation" },
  secondary: { label: "Secondary source", className: "text-muted-foreground", description: "Supported by a non-official source" },
  estimated: { label: "Estimated", className: "text-warn", description: "Reasoned planning estimate, not a provider guarantee" },
  unverified: { label: "Unverified", className: "text-muted-foreground", description: "Insufficient evidence" },
  blocked: { label: "Blocked", className: "text-bad", description: "Investigation cannot proceed without human intervention" },
};

export const DIFFICULTY_META: Record<string, string> = {
  Easy: "text-ok",
  Moderate: "text-foreground",
  Hard: "text-warn",
  "Very hard": "text-bad",
  Incomplete: "text-muted-foreground",
};

export const APPROVAL_LABEL: Record<string, string> = {
  yes: "Approval required",
  no: "No approval needed",
  conditional: "Approval conditional",
  unknown: "Approval unknown",
};

export function safeHref(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function formatDate(d: string) {
  const t = Date.parse(d);
  if (Number.isNaN(t)) return d;
  return new Date(t).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

export function hostOf(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}
