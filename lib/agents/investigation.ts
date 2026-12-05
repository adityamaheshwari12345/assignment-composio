import { probeUrl, UnsafeUrlError } from "@/lib/security/safe-fetch";
import type { ProbeResult } from "@/lib/security/safe-fetch";
import type { GuideDraft } from "@/lib/schemas/guide";

export type InvestigationResult = GuideDraft["investigationResults"][number];

/**
 * Stage 3 — setup investigation via real, SSRF-guarded HTTP probes of public developer-portal URLs.
 * We only GET pages. We never submit forms, authenticate, or follow sign-in flows.
 * (A Playwright-based variant is in scripts/investigate.ts for local runs; serverless hosts can't run a browser.)
 */
/** Below this much visible text (no JavaScript executed) a 2xx page is treated as an unrendered client-side shell. */
export const MIN_RENDERED_TEXT = 200;

/** Pure classification of one probe. A blank client-rendered shell is "unknown", never "publicly accessible". */
export function classifyProbe(label: string, url: string, r: ProbeResult, timestamp: string): InvestigationResult {
  const redirectNote = r.redirects.length ? ` Redirected ${r.redirects.length}× to ${r.finalUrl}.` : "";
  const titleNote = r.title ? ` Page title: "${r.title}".` : "";
  const base = { action: `Open ${label}`, url, method: "http_probe" as const, timestamp };
  if (r.loginWall) {
    return { ...base, status: "blocked", observation: `HTTP ${r.status}.${redirectNote}${titleNote} The page requires signing in${r.hasPasswordField ? " (password field present)" : ""}; the agent stopped here.`, humanAction: "Sign in with your own developer account to continue this step." };
  }
  if (r.status >= 200 && r.status < 300 && r.textLength < MIN_RENDERED_TEXT) {
    return { ...base, status: "failed", observation: `HTTP ${r.status}.${redirectNote}${titleNote} The page is rendered client-side (${r.textLength} characters of text without JavaScript), so an HTTP probe cannot tell whether it requires sign-in. Result: unknown, not "accessible".`, humanAction: "Open the URL in your browser; it most likely requires signing in to your developer account." };
  }
  if (r.status >= 200 && r.status < 300) {
    return { ...base, status: "success", observation: `HTTP ${r.status}.${redirectNote}${titleNote} Publicly accessible.`, humanAction: null };
  }
  if (r.status === 401 || r.status === 403) {
    return { ...base, status: "blocked", observation: `HTTP ${r.status}.${redirectNote}${titleNote} Access denied to anonymous requests (may require sign-in or block automated clients).`, humanAction: "Open the URL in your browser while signed in." };
  }
  return { ...base, status: "failed", observation: `HTTP ${r.status}.${redirectNote}${titleNote}`, humanAction: "Verify the URL manually; it may have moved." };
}

export async function investigate(targets: { label: string; url: string | null }[]): Promise<InvestigationResult[]> {
  const seen = new Set<string>();
  const results: InvestigationResult[] = [];
  for (const t of targets) {
    if (!t.url || seen.has(t.url)) continue;
    seen.add(t.url);
    const timestamp = new Date().toISOString();
    try {
      results.push(classifyProbe(t.label, t.url, await probeUrl(t.url), timestamp));
    } catch (e) {
      results.push({
        action: `Open ${t.label}`,
        url: t.url,
        method: "http_probe",
        status: e instanceof UnsafeUrlError ? "skipped" : "failed",
        observation: e instanceof UnsafeUrlError ? `Skipped by URL safety policy: ${e.message}` : `Request failed: ${(e as Error).message}`,
        humanAction: null,
        timestamp,
      });
    }
  }
  return results;
}
