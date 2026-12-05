import {
  DIFFICULTY_DIMENSIONS,
  type Computed,
  type EvidenceStatus,
  type Guide,
  type GuideDraft,
} from "@/lib/schemas/guide";

export type DifficultyLabel = Computed["difficultyLabel"];

export function labelForScore(score: number): Exclude<DifficultyLabel, "Incomplete"> {
  if (score <= 25) return "Easy";
  if (score <= 50) return "Moderate";
  if (score <= 75) return "Hard";
  return "Very hard";
}

/**
 * Difficulty = SUM(dimension score / 5 × weight). Product-defined heuristic.
 * If any dimension is unknown (null) the assessment is INCOMPLETE: we report the
 * partial score of the known dimensions but never silently treat unknown as easy.
 */
export function computeDifficulty(breakdown: GuideDraft["summary"]["difficultyBreakdown"]) {
  let total = 0;
  let complete = true;
  for (const dim of DIFFICULTY_DIMENSIONS) {
    const entry = breakdown.find((b) => b.dimension === dim.key);
    if (!entry || entry.score === null || Number.isNaN(entry.score)) {
      complete = false;
      continue;
    }
    const s = Math.max(0, Math.min(5, Math.round(entry.score)));
    total += (s / 5) * dim.weight;
  }
  const rounded = Math.round(total * 10) / 10;
  return complete
    ? { difficultyScore: rounded, difficultyLabel: labelForScore(rounded), difficultyComplete: true, partialScore: null }
    : { difficultyScore: null, difficultyLabel: "Incomplete" as const, difficultyComplete: false, partialScore: rounded };
}

/** Every material factual claim in a guide that carries an evidence status. Estimates are excluded from coverage. */
export function collectClaims(g: GuideDraft): { kind: string; status: EvidenceStatus }[] {
  const claims: { kind: string; status: EvidenceStatus }[] = [];
  const push = (kind: string, status: EvidenceStatus) => claims.push({ kind, status });
  g.prerequisites.forEach((p) => push("prerequisite", p.evidenceStatus));
  g.setupSteps.forEach((s) => push("step", s.evidenceStatus));
  g.blockers.forEach((b) => push("blocker", b.evidenceStatus));
  g.summary.potentialCosts.forEach((c) => push("cost", c.evidenceStatus));
  g.approval.approvalTypes.forEach((a) => push("approval", a.evidenceStatus));
  g.approval.noReviewCases.forEach((a) => push("approval", a.evidenceStatus));
  g.approval.submissionMaterials.forEach((a) => push("approval", a.evidenceStatus));
  if (g.approval.publishedTimeline) push("timeline", g.approval.publishedTimeline.evidenceStatus);
  const oc = g.oauthConfiguration;
  [oc.authorizationEndpoint, oc.tokenEndpoint, oc.pkce, oc.refreshTokenSupport, oc.tokenExpiry]
    .filter((f): f is NonNullable<typeof f> => f !== null)
    .forEach((f) => push("oauth", f.evidenceStatus));
  oc.supportedFlows.forEach((f) => push("oauth", f.evidenceStatus));
  oc.redirectUriRules.forEach((f) => push("oauth", f.evidenceStatus));
  oc.scopes.forEach((s) => push("scope", s.evidenceStatus));
  return claims;
}

export function computeEvidence(g: GuideDraft) {
  const claims = collectClaims(g);
  const counts: Record<string, number> = {};
  for (const c of claims) counts[c.status] = (counts[c.status] ?? 0) + 1;
  const factual = claims.filter((c) => c.status !== "estimated");
  const backed = factual.filter((c) => c.status === "documented" || c.status === "tested").length;
  const coverage = factual.length ? Math.round((backed / factual.length) * 1000) / 10 : 0;
  return { evidenceCoverage: coverage, evidenceCounts: counts };
}

export function finalizeGuide(draft: GuideDraft): Guide {
  return {
    ...draft,
    computed: { ...computeDifficulty(draft.summary.difficultyBreakdown), ...computeEvidence(draft) },
  };
}
