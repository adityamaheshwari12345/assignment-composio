import type { EvidenceStatus, GuideDraft, Source } from "@/lib/schemas/guide";

export type RegistryEntry = {
  id: string; // R1, R2 ...
  url: string;
  title: string;
  kind: "search_result" | "fetched";
  text: string | null;
  retrievedAt: string;
  official: boolean;
  composio: boolean;
};

const TWO_LEVEL_TLDS = new Set(["co.uk", "org.uk", "ac.uk", "com.au", "net.au", "co.in", "co.jp", "com.br", "co.nz", "com.sg"]);

export function registrableDomain(hostOrUrl: string): string {
  let host = hostOrUrl;
  try {
    host = new URL(hostOrUrl).hostname;
  } catch {
    /* already a host */
  }
  const parts = host.toLowerCase().replace(/^www\./, "").split(".");
  if (parts.length <= 2) return parts.join(".");
  const lastTwo = parts.slice(-2).join(".");
  return TWO_LEVEL_TLDS.has(lastTwo) ? parts.slice(-3).join(".") : lastTwo;
}

export function normalizeUrl(u: string) {
  try {
    const url = new URL(u);
    url.hash = "";
    const s = url.toString();
    return s.endsWith("/") ? s.slice(0, -1) : s;
  } catch {
    return u.trim();
  }
}

const norm = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** True if a meaningful prefix of the excerpt appears verbatim in the fetched page. */
export function excerptAppearsIn(excerpt: string, text: string | null): boolean | null {
  if (!text) return null;
  const e = norm(excerpt).replace(/^"|"$/g, "").replace(/\.\.\.|…/g, " ");
  if (e.length < 12) return null;
  const probe = e.slice(0, Math.min(80, e.length)).trim();
  return norm(text).includes(probe);
}

export type VerificationReport = {
  guide: GuideDraft;
  corrections: GuideDraft["corrections"];
  warnings: string[];
  stats: { sourcesKept: number; sourcesRemoved: number; claimsDowngraded: number; excerptsVerified: number; excerptsUnverified: number };
};

/**
 * Deterministic evidence verification applied to every AI-generated draft before it is saved.
 * - Sources must correspond to documents actually retrieved in this run (matched by URL).
 * - Source type is re-derived from the domain (official vs Composio vs secondary), never trusted from the model.
 * - Quotes are checked against fetched page text.
 * - Claims citing nothing valid are downgraded; "documented" requires an official source; "tested" is reserved for
 *   observations from the investigation probe.
 * - Endpoints and scopes without a valid source are removed (we never show unsupported OAuth values).
 * - Officially "published" review timelines require an official source.
 */
export function verifyDraft(draft: GuideDraft, registry: RegistryEntry[]): VerificationReport {
  const g: GuideDraft = structuredClone(draft);
  const corrections: GuideDraft["corrections"] = [];
  const warnings: string[] = [];
  const stats = { sourcesKept: 0, sourcesRemoved: 0, claimsDowngraded: 0, excerptsVerified: 0, excerptsUnverified: 0 };

  const byUrl = new Map(registry.map((r) => [normalizeUrl(r.url), r]));
  const byId = new Map(registry.map((r) => [r.id, r]));

  // 1. Sources
  const kept: Source[] = [];
  const idMap = new Map<string, string>(); // draft id -> kept id
  for (const s of g.sources) {
    const reg = byUrl.get(normalizeUrl(s.url)) ?? byId.get(s.id);
    if (!reg) {
      stats.sourcesRemoved++;
      corrections.push({
        original: `Cited source "${s.title}" (${s.url})`,
        corrected: "Removed — this URL was not retrieved during the research run",
        reason: "Evidence verification only accepts sources the research tools actually retrieved.",
        sourceIds: [],
      });
      continue;
    }
    if (idMap.has(s.id)) continue;
    const sourceType: Source["sourceType"] = reg.composio
      ? "composio_docs"
      : reg.official
        ? s.sourceType === "official_policy" || s.sourceType === "official_blog"
          ? s.sourceType
          : "official_docs"
        : "secondary";
    let excerpt = s.excerpt;
    const appears = excerptAppearsIn(s.excerpt, reg.text);
    if (appears === true) stats.excerptsVerified++;
    else if (appears === false) {
      stats.excerptsUnverified++;
      excerpt = `(paraphrase) ${s.excerpt}`;
    }
    idMap.set(s.id, s.id);
    kept.push({ ...s, url: reg.url, title: reg.title || s.title, sourceType, excerpt });
    stats.sourcesKept++;
  }
  g.sources = kept;
  const keptById = new Map(kept.map((s) => [s.id, s]));
  const isOfficial = (id: string) => {
    const t = keptById.get(id)?.sourceType;
    return t === "official_docs" || t === "official_policy" || t === "official_blog";
  };

  const fixIds = (ids: string[]) => ids.filter((id) => keptById.has(id));
  const fixStatus = (status: EvidenceStatus, ids: string[], label: string): EvidenceStatus => {
    let next = status;
    if (status === "tested") next = ids.some(isOfficial) ? "documented" : "unverified";
    if (next === "documented" && !ids.some(isOfficial)) next = ids.length ? "secondary" : "unverified";
    if (next === "secondary" && ids.length === 0) next = "unverified";
    if (next !== status) {
      stats.claimsDowngraded++;
      warnings.push(`${label}: evidence "${status}" → "${next}"`);
    }
    return next;
  };

  type Claim = { sourceIds: string[]; evidenceStatus: EvidenceStatus };
  const fixClaim = <T extends Claim>(c: T, label: string): T => {
    const ids = fixIds(c.sourceIds);
    return { ...c, sourceIds: ids, evidenceStatus: fixStatus(c.evidenceStatus, ids, label) };
  };
  const fixRefs = <T extends { sourceIds: string[] }>(c: T): T => ({ ...c, sourceIds: fixIds(c.sourceIds) });

  g.prerequisites = g.prerequisites.map((p) => fixClaim(p, `Prerequisite "${p.item}"`));
  g.blockers = g.blockers.map((b) => ({ ...fixClaim(b, `Blocker "${b.title}"`), resolutionTested: false }));
  g.summary.potentialCosts = g.summary.potentialCosts.map((c) => fixClaim(c, `Cost "${c.item}"`));
  g.summary.difficultyBreakdown = g.summary.difficultyBreakdown.map(fixRefs);
  for (const k of ["activeSetupEffort", "timeToTestConnection", "approvalWait", "timeToProduction"] as const) {
    const e = g.summary[k];
    const ids = fixIds(e.sourceIds);
    g.summary[k] = { ...e, sourceIds: ids, evidenceStatus: e.evidenceStatus === "estimated" ? "estimated" : fixStatus(e.evidenceStatus, ids, k) };
  }
  g.scenarios = g.scenarios.map(fixRefs);
  g.integrationPaths = g.integrationPaths.map(fixRefs);
  g.managedOAuth = fixRefs(g.managedOAuth);
  if (g.managedOAuth.availability !== "unknown" && !g.managedOAuth.sourceIds.some((id) => keptById.get(id)?.sourceType === "composio_docs")) {
    corrections.push({
      original: `Composio managed OAuth: ${g.managedOAuth.availability}`,
      corrected: "unknown",
      reason: "Managed OAuth availability is only shown when confirmed by a retrieved docs.composio.dev page.",
      sourceIds: [],
    });
    g.managedOAuth.availability = "unknown";
  }

  g.setupSteps = g.setupSteps.map((s) => {
    const fixed = fixClaim(s, `Step "${s.title}"`);
    if (fixed.officialUrl && !byUrl.has(normalizeUrl(fixed.officialUrl)) && !kept.some((k) => registrableDomain(k.url) === registrableDomain(fixed.officialUrl!))) {
      warnings.push(`Step "${s.title}": officialUrl ${fixed.officialUrl} not on a retrieved domain — removed`);
      fixed.officialUrl = null;
    }
    if (fixed.agentActionStatus === "completed" && fixed.responsibleParty !== "agent") {
      fixed.agentActionStatus = "not_attempted";
      warnings.push(`Step "${s.title}": agent cannot have completed a human step — set to not_attempted`);
    }
    return fixed;
  });

  // OAuth facts: drop unsupported values entirely.
  const oc = g.oauthConfiguration;
  for (const k of ["authorizationEndpoint", "tokenEndpoint", "pkce", "refreshTokenSupport", "tokenExpiry"] as const) {
    const f = oc[k];
    if (!f) continue;
    const fixed = fixClaim(f, k);
    if (!fixed.sourceIds.length) {
      corrections.push({
        original: `${k}: ${f.value}`,
        corrected: "Removed (unknown)",
        reason: "No retrieved source supported this value; OAuth Navigator never shows unsupported endpoints.",
        sourceIds: [],
      });
      oc[k] = null;
    } else oc[k] = fixed;
  }
  oc.supportedFlows = oc.supportedFlows.map((f) => fixClaim(f, "Flow"));
  oc.redirectUriRules = oc.redirectUriRules.map((f) => fixClaim(f, "Redirect rule"));
  const scopesBefore = oc.scopes.length;
  oc.scopes = oc.scopes.map((s) => fixClaim(s, `Scope ${s.value}`)).filter((s) => s.sourceIds.length > 0);
  if (oc.scopes.length < scopesBefore)
    corrections.push({
      original: `${scopesBefore} scope values proposed`,
      corrected: `${oc.scopes.length} kept`,
      reason: "Scope strings without a retrieved source were removed to avoid fabricated scope names.",
      sourceIds: [],
    });

  const ap = g.approval;
  ap.approvalTypes = ap.approvalTypes.map((a) => fixClaim(a, `Approval "${a.name}"`));
  ap.noReviewCases = ap.noReviewCases.map((a) => fixClaim(a, "No-review case"));
  ap.submissionMaterials = ap.submissionMaterials.map((a) => fixClaim(a, "Submission material"));
  ap.rejectionRisks = ap.rejectionRisks.map(fixRefs);
  ap.estimatedTimeline = { ...ap.estimatedTimeline, sourceIds: fixIds(ap.estimatedTimeline.sourceIds) };
  if (ap.publishedTimeline) {
    const ids = fixIds(ap.publishedTimeline.sourceIds);
    if (!ids.some(isOfficial)) {
      corrections.push({
        original: `Published review timeline: ${ap.publishedTimeline.value}`,
        corrected: "Provider has not published a reliable review timeline (in retrieved sources).",
        reason: "A timeline is only labelled 'published' when an official retrieved page states it.",
        sourceIds: [],
      });
      ap.publishedTimeline = null;
    } else ap.publishedTimeline = { ...ap.publishedTimeline, sourceIds: ids, evidenceStatus: "documented" };
  }
  g.corrections = [...g.corrections.map(fixRefs), ...corrections];
  return { guide: g, corrections, warnings, stats };
}
