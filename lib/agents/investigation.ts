import { probeUrl, UnsafeUrlError } from "@/lib/security/safe-fetch";
import type { GuideDraft } from "@/lib/schemas/guide";

export type InvestigationResult = GuideDraft["investigationResults"][number];

/**
 * Stage 3 — setup investigation via real, SSRF-guarded HTTP probes of public developer-portal URLs.
 * We only GET pages. We never submit forms, authenticate, or follow sign-in flows.
 * (A Playwright-based variant is in scripts/investigate.ts for local runs; serverless hosts can't run a browser.)
 */
export async function investigate(targets: { label: string; url: string | null }[]): Promise<InvestigationResult[]> {
  const seen = new Set<string>();
  const results: InvestigationResult[] = [];
  for (const t of targets) {
    if (!t.url || seen.has(t.url)) continue;
    seen.add(t.url);
    const timestamp = new Date().toISOString();
    try {
      const r = await probeUrl(t.url);
      const redirectNote = r.redirects.length ? ` Redirected ${r.redirects.length}× to ${r.finalUrl}.` : "";
      const titleNote = r.title ? ` Page title: "${r.title}".` : "";
      if (r.loginWall) {
        results.push({
          action: `Open ${t.label}`,
          url: t.url,
          method: "http_probe",
          status: "blocked",
          observation: `HTTP ${r.status}.${redirectNote}${titleNote} The page requires signing in${r.hasPasswordField ? " (password field present)" : ""}; the agent stopped here.`,
          humanAction: "Sign in with your own developer account to continue this step.",
          timestamp,
        });
      } else if (r.status >= 200 && r.status < 300) {
        results.push({
          action: `Open ${t.label}`,
          url: t.url,
          method: "http_probe",
          status: "success",
          observation: `HTTP ${r.status}.${redirectNote}${titleNote} Publicly accessible.`,
          humanAction: null,
          timestamp,
        });
      } else if (r.status === 401 || r.status === 403) {
        results.push({
          action: `Open ${t.label}`,
          url: t.url,
          method: "http_probe",
          status: "blocked",
          observation: `HTTP ${r.status}.${redirectNote}${titleNote} Access denied to anonymous requests (may require sign-in or block automated clients).`,
          humanAction: "Open the URL in your browser while signed in.",
          timestamp,
        });
      } else {
        results.push({
          action: `Open ${t.label}`,
          url: t.url,
          method: "http_probe",
          status: "failed",
          observation: `HTTP ${r.status}.${redirectNote}${titleNote}`,
          humanAction: "Verify the URL manually; it may have moved.",
          timestamp,
        });
      }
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
