import { z } from "zod";

/**
 * OAuth Navigator guide schema.
 *
 * `GuideDraftSchema` is what a researcher (human or AI pipeline) produces.
 * `GuideSchema` adds fields that are always COMPUTED in code (difficulty score,
 * label, evidence coverage) so that no model or author can assert them directly.
 */

export const EvidenceStatus = z.enum([
  "tested", // actually performed by the developer or investigation agent
  "documented", // supported by official provider documentation
  "secondary", // supported by a non-official source
  "estimated", // reasoned planning estimate, not a provider guarantee
  "unverified", // insufficient evidence
  "blocked", // investigation cannot proceed without human intervention
]);
export type EvidenceStatus = z.infer<typeof EvidenceStatus>;

const SourceIds = z
  .array(z.string())
  .describe("IDs of entries in `sources` (e.g. S1) that support this claim. Empty if none.");

export const SourceSchema = z.object({
  id: z.string().describe("Short stable ID, e.g. S1"),
  title: z.string(),
  url: z.string(),
  sourceType: z.enum(["official_docs", "official_policy", "official_blog", "composio_docs", "secondary"]),
  accessedAt: z.string().describe("ISO-8601 date the source was retrieved"),
  excerpt: z.string().describe("Short verbatim quote or tight paraphrase of what the source says that matters here"),
});
export type Source = z.infer<typeof SourceSchema>;

/** A single factual value with its own evidence. */
export const FactSchema = z.object({
  value: z.string(),
  evidenceStatus: EvidenceStatus,
  sourceIds: SourceIds,
});
export type Fact = z.infer<typeof FactSchema>;

export const DurationUnit = z.enum(["minutes", "hours", "days", "weeks", "months"]);

export const EstimateSchema = z.object({
  min: z.number().nullable().describe("Lower bound, null if unknown"),
  max: z.number().nullable().describe("Upper bound, null if unknown"),
  unit: DurationUnit,
  assumptions: z.array(z.string()),
  evidenceStatus: EvidenceStatus,
  sourceIds: SourceIds,
  note: z
    .string()
    .nullable()
    .describe("e.g. 'Provider has not published a reliable review timeline.'"),
});
export type Estimate = z.infer<typeof EstimateSchema>;

export const DIFFICULTY_DIMENSIONS = [
  { key: "prerequisites", label: "Developer account & prerequisites", weight: 15 },
  { key: "oauth_config", label: "OAuth configuration complexity", weight: 20 },
  { key: "scopes", label: "Scope & permission restrictions", weight: 20 },
  { key: "approval", label: "External approval & waiting", weight: 25 },
  { key: "compliance", label: "Compliance & security requirements", weight: 20 },
] as const;
export type DimensionKey = (typeof DIFFICULTY_DIMENSIONS)[number]["key"];

export const DimensionScoreSchema = z.object({
  dimension: z.enum(["prerequisites", "oauth_config", "scopes", "approval", "compliance"]),
  score: z
    .number()
    .nullable()
    .describe("0-5 integer per rubric; null when evidence is insufficient to score"),
  reason: z.string(),
  sourceIds: SourceIds,
});

export const ResponsibleParty = z.enum(["agent", "human", "both"]);

export const BlockerSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  whenItOccurs: z.string(),
  impact: z.enum(["low", "medium", "high"]),
  resolution: z.string(),
  responsible: z.string().describe("Who resolves it, e.g. 'Developer', 'Workspace admin', 'Google reviewer'"),
  evidenceStatus: EvidenceStatus,
  sourceIds: SourceIds,
  resolutionTested: z.boolean(),
});
export type Blocker = z.infer<typeof BlockerSchema>;

export const SetupStepSchema = z.object({
  id: z.string(),
  title: z.string(),
  phase: z.enum(["test", "production"]).describe("test = needed for first test connection; production = only needed to go live"),
  instructions: z.array(z.string()),
  expectedResult: z.string(),
  officialUrl: z.string().nullable(),
  estimatedEffort: z.object({ min: z.number().nullable(), max: z.number().nullable(), unit: DurationUnit }),
  prerequisites: z.array(z.string()),
  responsibleParty: ResponsibleParty,
  agentActionStatus: z
    .enum(["completed", "attempted_blocked", "not_attempted", "not_possible"])
    .describe("What the research agent ACTUALLY did for this step. Never 'completed' unless it was executed."),
  agentActionNote: z.string().nullable(),
  evidenceStatus: EvidenceStatus,
  sourceIds: SourceIds,
  blockers: z.array(z.object({ title: z.string(), resolution: z.string() })),
});
export type SetupStep = z.infer<typeof SetupStepSchema>;

export const ScopeSchema = z.object({
  value: z.string().describe("Exact scope string as documented by the provider"),
  description: z.string(),
  sensitivity: z.enum(["standard", "sensitive", "restricted", "admin", "unknown"]),
  approvalImpact: z.string().nullable(),
  evidenceStatus: EvidenceStatus,
  sourceIds: SourceIds,
});

export const ApprovalTypeSchema = z.object({
  type: z.enum(["provider_verification", "marketplace_review", "workspace_admin", "security_assessment", "other"]),
  name: z.string(),
  requirement: z.enum(["required", "conditional", "not_required", "unknown"]),
  when: z.string().describe("What triggers it"),
  description: z.string(),
  evidenceStatus: EvidenceStatus,
  sourceIds: SourceIds,
});

export const GuideDraftSchema = z.object({
  app: z.object({
    name: z.string(),
    slug: z.string(),
    website: z.string().nullable(),
    developerPortal: z.string().nullable(),
    category: z.string(),
    oauthSupport: z.enum(["supported", "unsupported", "unknown"]),
    authMethods: z.array(z.string()),
  }),
  context: z.object({
    useCase: z.string(),
    distributionType: z.enum(["internal", "public", "marketplace", "unspecified"]),
    requestedScopes: z.array(z.string()),
    assumptions: z.array(z.string()),
    isDefaultContext: z.boolean().describe("true when the developer did not specify a use case and a disclosed default was used"),
  }),
  summary: z.object({
    verdict: z.string().describe("One or two sentence plain-language launch-planning verdict"),
    difficultyBreakdown: z.array(DimensionScoreSchema),
    activeSetupEffort: EstimateSchema,
    timeToTestConnection: EstimateSchema,
    approvalWait: EstimateSchema,
    timeToProduction: EstimateSchema,
    approvalRequired: z.enum(["yes", "no", "conditional", "unknown"]),
    approvalSummary: z.string(),
    potentialCosts: z.array(
      z.object({ item: z.string(), detail: z.string(), evidenceStatus: EvidenceStatus, sourceIds: SourceIds }),
    ),
    nextAction: z.string().describe("The single most important next step for the developer"),
  }),
  scenarios: z
    .array(
      z.object({
        scenario: z.enum(["internal_testing", "public_multi_user", "marketplace", "sensitive_data"]),
        summary: z.string(),
        approvalRequired: z.enum(["yes", "no", "conditional", "unknown"]),
        keyDifferences: z.array(z.string()),
        sourceIds: SourceIds,
      }),
    )
    .describe("How requirements change by distribution / data sensitivity"),
  managedOAuth: z.object({
    availability: z.enum(["available", "unavailable", "unknown"]),
    recommendation: z.string(),
    whenToUseCustom: z.string(),
    sourceIds: SourceIds,
  }),
  integrationPaths: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      bestFor: z.string(),
      recommended: z.boolean(),
      sourceIds: SourceIds,
    }),
  ),
  prerequisites: z.array(
    z.object({
      item: z.string(),
      requirement: z.enum(["required", "conditional", "optional"]),
      condition: z.string().nullable(),
      evidenceStatus: EvidenceStatus,
      sourceIds: SourceIds,
    }),
  ),
  setupSteps: z.array(SetupStepSchema),
  oauthConfiguration: z.object({
    authorizationEndpoint: FactSchema.nullable(),
    tokenEndpoint: FactSchema.nullable(),
    supportedFlows: z.array(FactSchema),
    pkce: FactSchema.nullable(),
    refreshTokenSupport: FactSchema.nullable(),
    tokenExpiry: FactSchema.nullable(),
    redirectUriRules: z.array(FactSchema),
    clientCredentialNotes: z.array(z.string()),
    scopes: z.array(ScopeSchema),
  }),
  approval: z.object({
    approvalTypes: z.array(ApprovalTypeSchema),
    noReviewCases: z.array(FactSchema).describe("Use cases that can operate without review"),
    submissionMaterials: z.array(FactSchema),
    reviewStages: z.array(z.string()),
    publishedTimeline: FactSchema.nullable().describe("Only an officially published timeline; null otherwise"),
    estimatedTimeline: EstimateSchema,
    rejectionRisks: z.array(z.object({ risk: z.string(), mitigation: z.string(), sourceIds: SourceIds })),
  }),
  readinessTimeline: z.array(
    z.object({
      milestone: z.enum([
        "developer_account",
        "app_registered",
        "test_connection",
        "internal_testing",
        "verification_submitted",
        "provider_approval",
        "production_ready",
      ]),
      label: z.string(),
      gate: z.enum(["immediate", "self_paced", "external_approval", "not_applicable"]),
      estimate: z.string(),
    }),
  ),
  blockers: z.array(BlockerSchema),
  humanHandoffs: z.array(
    z.object({
      task: z.string(),
      agentCanDo: z.string(),
      agentDid: z.string().describe("Only what was actually executed"),
      humanNeeded: z.boolean(),
      nextAction: z.string(),
    }),
  ),
  investigationResults: z.array(
    z.object({
      action: z.string(),
      url: z.string().nullable(),
      method: z.enum(["http_probe", "playwright", "web_fetch", "web_search", "manual_review"]),
      status: z.enum(["success", "blocked", "failed", "skipped"]),
      observation: z.string(),
      humanAction: z.string().nullable(),
      timestamp: z.string(),
    }),
  ),
  corrections: z.array(
    z.object({ original: z.string(), corrected: z.string(), reason: z.string(), sourceIds: SourceIds }),
  ),
  uncertainties: z.array(z.object({ topic: z.string(), detail: z.string(), howToResolve: z.string() })),
  sources: z.array(SourceSchema),
  lastVerifiedAt: z.string(),
  generatedBy: z.enum(["manual_research", "ai_pipeline"]),
});
export type GuideDraft = z.infer<typeof GuideDraftSchema>;

export const ComputedSchema = z.object({
  difficultyScore: z.number().nullable(),
  difficultyLabel: z.enum(["Easy", "Moderate", "Hard", "Very hard", "Incomplete"]),
  difficultyComplete: z.boolean(),
  partialScore: z.number().nullable(),
  evidenceCoverage: z.number().describe("0-100: % of material factual claims backed by official docs or tests"),
  evidenceCounts: z.record(z.string(), z.number()),
});
export type Computed = z.infer<typeof ComputedSchema>;

export const GuideSchema = GuideDraftSchema.extend({ computed: ComputedSchema });
export type Guide = z.infer<typeof GuideSchema>;
