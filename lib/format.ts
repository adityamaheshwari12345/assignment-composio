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
  tested: { label: "Tested", className: "bg-emerald-50 text-emerald-800 ring-emerald-600/20", description: "Actually performed by the developer or investigation agent" },
  documented: { label: "Documented", className: "bg-blue-50 text-blue-800 ring-blue-600/20", description: "Supported by official provider documentation" },
  secondary: { label: "Secondary source", className: "bg-violet-50 text-violet-800 ring-violet-600/20", description: "Supported by a non-official source" },
  estimated: { label: "Estimated", className: "bg-amber-50 text-amber-800 ring-amber-600/20", description: "Reasoned planning estimate, not a provider guarantee" },
  unverified: { label: "Unverified", className: "bg-zinc-100 text-zinc-700 ring-zinc-500/20", description: "Insufficient evidence" },
  blocked: { label: "Blocked", className: "bg-red-50 text-red-800 ring-red-600/20", description: "Investigation cannot proceed without human intervention" },
};

export const DIFFICULTY_META: Record<string, string> = {
  Easy: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  Moderate: "bg-blue-50 text-blue-800 ring-blue-600/20",
  Hard: "bg-amber-50 text-amber-900 ring-amber-600/25",
  "Very hard": "bg-red-50 text-red-800 ring-red-600/20",
  Incomplete: "bg-zinc-100 text-zinc-700 ring-zinc-500/20",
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
