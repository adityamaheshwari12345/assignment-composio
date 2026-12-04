import { z } from "zod";
import { GuideDraftSchema, ScopeSchema, SetupStepSchema, type GuideDraft } from "@/lib/schemas/guide";

/**
 * Model-facing ("wire") variant of GuideDraftSchema for structured outputs.
 * The API limits schemas to 16 union/nullable parameters, so fields the pipeline owns are omitted and
 * low-value optional strings use "" for "none". `fromWire` converts back to the canonical GuideDraft.
 */
const S = GuideDraftSchema.shape;
const none = (what: string) => z.string().describe(`${what}. Empty string if none.`);

export const DraftWireSchema = GuideDraftSchema.omit({ investigationResults: true }).extend({
  app: S.app.extend({ website: none("Official website URL"), developerPortal: none("Developer portal URL") }),
  prerequisites: z.array(S.prerequisites.element.extend({ condition: none("When this applies") })),
  setupSteps: z.array(SetupStepSchema.extend({ agentActionNote: none("Note about what the agent did") })),
  oauthConfiguration: S.oauthConfiguration.extend({
    scopes: z.array(ScopeSchema.extend({ approvalImpact: none("Effect on approval/review") })),
  }),
});
export type DraftWire = z.infer<typeof DraftWireSchema>;

const orNull = (s: string) => (s.trim() ? s : null);

export function fromWire(w: DraftWire): GuideDraft {
  return {
    ...w,
    app: { ...w.app, website: orNull(w.app.website), developerPortal: orNull(w.app.developerPortal) },
    prerequisites: w.prerequisites.map((p) => ({ ...p, condition: orNull(p.condition) })),
    setupSteps: w.setupSteps.map((s) => ({ ...s, agentActionNote: orNull(s.agentActionNote) })),
    oauthConfiguration: { ...w.oauthConfiguration, scopes: w.oauthConfiguration.scopes.map((s) => ({ ...s, approvalImpact: orNull(s.approvalImpact) })) },
    investigationResults: [], // always replaced by the pipeline's real probe log
  };
}

/**
 * The full guide is too large to compile as ONE structured-output grammar, so drafting is split into four
 * parts generated in parallel and merged in code. Every part may contribute `sources` (cited by registry ID).
 */
export const DRAFT_PARTS = {
  summary: {
    label: "summary, difficulty & timelines",
    schema: DraftWireSchema.pick({ app: true, context: true, summary: true, sources: true, lastVerifiedAt: true, generatedBy: true }),
    instructions: "Produce ONLY: app, context, summary (incl. all five difficultyBreakdown dimensions and the four timelines), sources you cite, lastVerifiedAt, generatedBy.",
  },
  paths: {
    label: "integration paths, scenarios & prerequisites",
    schema: DraftWireSchema.pick({ scenarios: true, managedOAuth: true, integrationPaths: true, prerequisites: true, sources: true }),
    instructions: "Produce ONLY: scenarios, managedOAuth, integrationPaths, prerequisites, and the sources you cite.",
  },
  setup: {
    label: "setup steps & OAuth configuration",
    schema: DraftWireSchema.pick({ setupSteps: true, oauthConfiguration: true, readinessTimeline: true, sources: true }),
    instructions: "Produce ONLY: setupSteps, oauthConfiguration, readinessTimeline, and the sources you cite.",
  },
  approval: {
    label: "approval, blockers & handoffs",
    schema: DraftWireSchema.pick({ approval: true, blockers: true, humanHandoffs: true, corrections: true, uncertainties: true, sources: true }),
    instructions: "Produce ONLY: approval, blockers, humanHandoffs, corrections, uncertainties, and the sources you cite.",
  },
} as const;

export type DraftParts = {
  summary: z.infer<(typeof DRAFT_PARTS)["summary"]["schema"]>;
  paths: z.infer<(typeof DRAFT_PARTS)["paths"]["schema"]>;
  setup: z.infer<(typeof DRAFT_PARTS)["setup"]["schema"]>;
  approval: z.infer<(typeof DRAFT_PARTS)["approval"]["schema"]>;
};

export function mergeParts(p: DraftParts): DraftWire {
  const sources = new Map<string, DraftWire["sources"][number]>();
  for (const s of [...p.summary.sources, ...p.paths.sources, ...p.setup.sources, ...p.approval.sources]) if (!sources.has(s.id)) sources.set(s.id, s);
  return {
    ...p.summary,
    scenarios: p.paths.scenarios,
    managedOAuth: p.paths.managedOAuth,
    integrationPaths: p.paths.integrationPaths,
    prerequisites: p.paths.prerequisites,
    setupSteps: p.setup.setupSteps,
    oauthConfiguration: p.setup.oauthConfiguration,
    readinessTimeline: p.setup.readinessTimeline,
    approval: p.approval.approval,
    blockers: p.approval.blockers,
    humanHandoffs: p.approval.humanHandoffs,
    corrections: p.approval.corrections,
    uncertainties: p.approval.uncertainties,
    sources: [...sources.values()],
  };
}
