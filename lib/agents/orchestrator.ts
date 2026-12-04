import { getResearchProvider } from "@/lib/ai/anthropic";
import { LimitError, assertBudget } from "@/lib/security/limits";
import { ResearchConfigError, ResearchProviderError, addUsage, diffUsage, type ResearchProvider, type ResearchResult } from "@/lib/ai/provider";
import { addEvent, claimRun, saveRunProgress, type RunRow, type RunState, type StageKey } from "@/lib/db/runs";
import { findExistingGuide, saveGuide, slugify } from "@/lib/db/repo";
import { GuideDraftSchema } from "@/lib/schemas/guide";
import { finalizeGuide } from "@/lib/scoring";
import { assertSafeUrlShape } from "@/lib/security/safe-fetch";
import { DISCOVERY_EXTRACT_SYSTEM, DiscoverySchema } from "./discovery";
import { DRAFT_PARTS, fromWire, mergeParts, type DraftParts } from "./draft-wire";
import { investigate } from "./investigation";
import {
  RESEARCH_SYSTEM_PROMPT,
  approvalResearchPrompt,
  discoveryPrompt,
  draftingPrompt,
  oauthResearchPrompt,
} from "./prompts";
import { normalizeUrl, registrableDomain, verifyDraft } from "./verification";

const MAX_SEARCHES = Number(process.env.RESEARCH_MAX_SEARCHES ?? 6);
const MAX_FETCHES = Number(process.env.RESEARCH_MAX_FETCHES ?? 8);
const MAX_REGISTRY = 60;
const REGISTRY_TEXT_LIMIT = 20_000;
export const STAGE_LEASE_SECONDS = 295;

type StageOutcome = { state: RunState; next: StageKey; status?: RunRow["status"]; error?: string | null; guideId?: string | null };

function officialDomains(state: RunState): Set<string> {
  const d = state.discovery;
  const set = new Set<string>();
  for (const u of [d?.officialWebsite, d?.developerDocsUrl, d?.developerPortalUrl, d?.appRegistrationUrl]) {
    if (u) set.add(registrableDomain(u));
  }
  return set;
}

/** Merge newly retrieved documents into the run's source registry (dedup by URL, assign stable R-ids). */
function mergeRegistry(state: RunState, res: ResearchResult, stage: string, runId: string) {
  const official = officialDomains(state);
  for (const s of res.sources) {
    const key = normalizeUrl(s.url);
    const existing = state.registry.find((r) => normalizeUrl(r.url) === key);
    if (existing) {
      if (s.kind === "fetched" && existing.kind !== "fetched") {
        existing.kind = "fetched";
        existing.text = s.text?.slice(0, REGISTRY_TEXT_LIMIT) ?? null;
        existing.title = s.title || existing.title;
      }
      continue;
    }
    if (state.registry.length >= MAX_REGISTRY) break;
    const host = registrableDomain(s.url);
    state.registry.push({
      id: `R${state.registry.length + 1}`,
      url: s.url,
      title: s.title,
      kind: s.kind,
      text: s.text?.slice(0, REGISTRY_TEXT_LIMIT) ?? null,
      retrievedAt: s.retrievedAt,
      official: official.has(host),
      composio: host === "composio.dev",
    });
  }
  // Re-evaluate officialness once discovery establishes the official domains.
  for (const r of state.registry) {
    const host = registrableDomain(r.url);
    r.official = official.has(host);
    r.composio = host === "composio.dev";
  }
  addUsage(state.usage, res.usage);
  void runId;
  void stage;
}

async function logToolCalls(runId: string, stage: string, res: ResearchResult) {
  for (const t of res.toolCalls) {
    await addEvent(runId, {
      stage,
      action: t.tool === "web_search" ? `Searched: ${t.input}` : `Fetched page`,
      status: t.status === "completed" ? "completed" : "failed",
      sourceUrl: t.tool === "web_fetch" ? t.input : null,
      observation: t.detail,
    });
  }
}

function registryListing(state: RunState, onlyFetched = false) {
  return state.registry
    .filter((r) => !onlyFetched || r.kind === "fetched")
    .map((r) => `${r.id} | ${r.official ? "OFFICIAL" : r.composio ? "COMPOSIO" : "secondary"} | ${r.kind} | ${r.title} | ${r.url}`)
    .join("\n");
}

async function stageDiscovery(run: RunRow, provider: ResearchProvider, state: RunState): Promise<StageOutcome> {
  const id = run.id;
  await addEvent(id, { stage: "discovery", action: `Identifying "${state.input.query}"`, status: "started" });
  const res = await provider.research({
    system: RESEARCH_SYSTEM_PROMPT,
    prompt: discoveryPrompt(state.input),
    maxSearches: 3,
    maxFetches: 3,
  });
  await logToolCalls(id, "discovery", res);
  const { data: discovery, usage } = await provider.extract({
    system: DISCOVERY_EXTRACT_SYSTEM,
    schema: DiscoverySchema,
    maxTokens: 8000,
    prompt: `Research notes:\n<notes>\n${res.notes}\n</notes>\n\nRetrieved URLs:\n${res.sources.map((s) => `- ${s.title} | ${s.url}`).join("\n")}\n\nOriginal query: ${state.input.query}`,
  });
  addUsage(state.usage, usage);

  // Sanity: discovered URLs must be safe public http(s) URLs.
  for (const k of ["officialWebsite", "developerDocsUrl", "developerPortalUrl", "appRegistrationUrl"] as const) {
    const u = discovery[k];
    if (!u) continue;
    try {
      assertSafeUrlShape(u);
    } catch {
      discovery[k] = null;
    }
  }
  discovery.slug = slugify(discovery.slug || discovery.appName);
  state.discovery = discovery;
  state.notes.discovery = res.notes;
  mergeRegistry(state, res, "discovery", id);

  if (discovery.status === "not_found") {
    await addEvent(id, {
      stage: "discovery",
      action: "Application not identified",
      status: "failed",
      observation: discovery.summary,
      humanAction: "Check the spelling, or enter the application's website URL instead.",
    });
    return { state, next: "discovery", status: "failed", error: "We couldn't identify an application matching that query." };
  }
  if (discovery.status === "ambiguous") {
    await addEvent(id, {
      stage: "discovery",
      action: `Ambiguous name — ${discovery.candidates.length} candidates`,
      status: "blocked",
      observation: discovery.candidates.map((c) => `${c.name} (${c.website})`).join("; "),
      humanAction: "Choose the application you meant.",
    });
    return { state, next: "discovery", status: "needs_input" };
  }
  await addEvent(id, {
    stage: "discovery",
    action: `Identified ${discovery.appName}`,
    status: "completed",
    sourceUrl: discovery.developerDocsUrl ?? discovery.officialWebsite,
    observation: `${discovery.summary} OAuth support: ${discovery.oauthSupport}. Auth methods: ${discovery.authMethods.join(", ") || "unknown"}.`,
  });
  if (!discovery.hasPublicDeveloperDocs)
    await addEvent(id, {
      stage: "discovery",
      action: "No public developer documentation found",
      status: "warning",
      observation: "The guide will be partial; many requirements will be marked unverified.",
    });

  // Existing guide check (same app + distribution + permissions), unless this is an explicit refresh.
  if (!run.refresh_of_slug) {
    const existing = await findExistingGuide(discovery.slug, state.input.distributionType, state.input.requestedPermissions);
    if (existing) {
      state.guideSlug = existing;
      await addEvent(id, {
        stage: "discovery",
        action: "Existing guide matches this app and context — reusing it",
        status: "completed",
        observation: `/guides/${existing}. Use "Refresh guide" on that page to re-research.`,
      });
      return { state, next: "done", status: "completed" };
    }
  }
  return { state, next: "oauth_research" };
}

async function stageResearch(run: RunRow, provider: ResearchProvider, state: RunState, which: "oauth_research" | "approval_research"): Promise<StageOutcome> {
  const id = run.id;
  const discoveryJson = JSON.stringify(state.discovery, null, 2);
  await addEvent(id, {
    stage: which,
    action: which === "oauth_research" ? "Researching OAuth registration, endpoints, scopes & redirect rules" : "Researching approval, distribution, compliance & costs",
    status: "started",
  });
  const half = (n: number) => Math.max(1, Math.ceil(n / 2));
  const res = await provider.research({
    system: RESEARCH_SYSTEM_PROMPT,
    prompt: which === "oauth_research" ? oauthResearchPrompt(state.input, discoveryJson) : approvalResearchPrompt(state.input, discoveryJson, state.discovery?.slug ?? ""),
    maxSearches: half(MAX_SEARCHES),
    maxFetches: half(MAX_FETCHES),
  });
  await logToolCalls(id, which, res);
  state.notes[which] = res.notes;
  mergeRegistry(state, res, which, id);
  const fetched = res.sources.filter((s) => s.kind === "fetched");
  const officialFetched = fetched.filter((s) => officialDomains(state).has(registrableDomain(s.url)));
  await addEvent(id, {
    stage: which,
    action: `Collected ${fetched.length} fetched page(s), ${officialFetched.length} official`,
    status: officialFetched.length ? "completed" : "warning",
    observation: officialFetched.length ? null : "No official documentation pages were fetched in this stage; findings will be marked unverified or secondary.",
  });
  return { state, next: which === "oauth_research" ? "approval_research" : "investigation" };
}

async function stageInvestigation(run: RunRow, state: RunState, probe: typeof investigate): Promise<StageOutcome> {
  const id = run.id;
  const d = state.discovery!;
  await addEvent(id, { stage: "investigation", action: "Probing public developer-portal entry points (read-only GET requests)", status: "started" });
  const results = await probe([
    { label: "app registration page", url: d.appRegistrationUrl },
    { label: "developer portal", url: d.developerPortalUrl },
    { label: "developer documentation", url: d.developerDocsUrl },
  ]);
  if (!results.length)
    await addEvent(id, { stage: "investigation", action: "No portal URLs to investigate", status: "warning", observation: "Discovery did not establish a developer portal or registration URL." });
  for (const r of results) {
    await addEvent(id, {
      stage: "investigation",
      action: r.action,
      status: r.status === "success" ? "completed" : r.status === "blocked" ? "blocked" : r.status === "skipped" ? "warning" : "failed",
      sourceUrl: r.url,
      observation: r.observation,
      humanAction: r.humanAction,
    });
  }
  state.investigation = results;
  return { state, next: "drafting" };
}

async function stageDrafting(run: RunRow, provider: ResearchProvider, state: RunState): Promise<StageOutcome> {
  const id = run.id;
  await addEvent(id, { stage: "drafting", action: "Generating structured guide from verified research notes", status: "started" });
  const today = new Date().toISOString().slice(0, 10);
  const basePrompt = draftingPrompt({
    input: state.input,
    discoveryJson: JSON.stringify(state.discovery, null, 2),
    notes: state.notes,
    registry: registryListing(state),
    investigation: JSON.stringify(state.investigation, null, 2),
    today,
  });
  const keys = Object.keys(DRAFT_PARTS) as (keyof typeof DRAFT_PARTS)[];
  // Four smaller structured calls in parallel (one grammar for the whole guide exceeds the API's size limit).
  const results = await Promise.all(
    keys.map(async (k) => {
      const part = DRAFT_PARTS[k];
      const r = await provider.extract({
        system: RESEARCH_SYSTEM_PROMPT,
        schema: part.schema,
        maxTokens: 32_000,
        prompt: `${basePrompt}\n\nTHIS CALL: ${part.instructions} Use the registry IDs (e.g. R3) as source ids.`,
      });
      await addEvent(id, { stage: "drafting", action: `Drafted ${part.label}`, status: "completed" });
      return [k, r] as const;
    }),
  );
  const parts = Object.fromEntries(results.map(([k, r]) => [k, r.data])) as DraftParts;
  for (const [, r] of results) {
    addUsage(state.usage, r.usage);
  }
  const data = mergeParts(parts);
  state.draft = fromWire(data);
  await addEvent(id, {
    stage: "drafting",
    action: "Draft guide assembled",
    status: "completed",
    observation: `${data.setupSteps.length} steps, ${data.blockers.length} blockers, ${data.sources.length} cited sources.`,
  });
  return { state, next: "verification" };
}

async function stageVerification(run: RunRow, state: RunState): Promise<StageOutcome> {
  const id = run.id;
  await addEvent(id, { stage: "verification", action: "Checking every citation against retrieved documents", status: "started" });
  const raw = GuideDraftSchema.safeParse(state.draft);
  if (!raw.success) {
    return { state, next: "drafting", status: "failed", error: "The generated guide did not match the required schema. Retry to regenerate the draft." };
  }
  const d = state.discovery!;
  const draft = raw.data;
  // Fields the pipeline owns — never trusted from the model.
  draft.app.slug = d.slug;
  draft.app.name = d.appName;
  draft.app.website = d.officialWebsite;
  draft.app.developerPortal = d.developerPortalUrl ?? draft.app.developerPortal;
  draft.context = { ...draft.context, useCase: state.input.useCase, distributionType: state.input.distributionType, requestedScopes: state.input.requestedPermissions, isDefaultContext: state.input.isDefaultContext };
  draft.investigationResults = state.investigation;
  draft.generatedBy = "ai_pipeline";
  draft.lastVerifiedAt = new Date().toISOString();
  for (const u of d.uncertainties) if (!draft.uncertainties.some((x) => x.detail === u)) draft.uncertainties.push({ topic: "Discovery", detail: u, howToResolve: "Confirm in the provider's official documentation." });

  const report = verifyDraft(draft, state.registry);
  await addEvent(id, {
    stage: "verification",
    action: `Sources: ${report.stats.sourcesKept} verified as retrieved, ${report.stats.sourcesRemoved} removed`,
    status: report.stats.sourcesRemoved ? "warning" : "completed",
    observation: `Quotes matched in fetched pages: ${report.stats.excerptsVerified}; not matched (labelled paraphrase): ${report.stats.excerptsUnverified}.`,
  });
  await addEvent(id, {
    stage: "verification",
    action: `${report.stats.claimsDowngraded} claim(s) downgraded, ${report.corrections.length} correction(s) recorded`,
    status: report.stats.claimsDowngraded || report.corrections.length ? "warning" : "completed",
    observation: report.warnings.slice(0, 12).join("\n") || null,
  });
  const guide = finalizeGuide(report.guide);
  await addEvent(id, {
    stage: "verification",
    action: `Difficulty: ${guide.computed.difficultyLabel}${guide.computed.difficultyScore !== null ? ` (${guide.computed.difficultyScore}/100)` : ""} · Evidence coverage ${guide.computed.evidenceCoverage}%`,
    status: "completed",
    observation: guide.computed.difficultyComplete ? null : "At least one difficulty dimension could not be scored — assessment marked incomplete.",
  });
  const saved = await saveGuide(guide);
  state.guideSlug = saved.slug;
  await addEvent(id, { stage: "verification", action: `Guide published (v${saved.version})`, status: "completed", observation: `/guides/${saved.slug}` });
  const unsupported = guide.app.oauthSupport === "unsupported";
  return { state, next: "done", status: unsupported ? "unsupported" : guide.computed.difficultyComplete ? "completed" : "partial", guideId: saved.guideId };
}

/**
 * Execute exactly ONE stage of a run inside the current request, persist the result, and return.
 * The research page calls this repeatedly; no work depends on in-memory state after a response ends.
 */
export type AdvanceDeps = {
  /** Injected in tests only (a clearly labelled test double). Production always uses the Anthropic provider. */
  provider?: () => ResearchProvider;
  investigate?: typeof investigate;
};

export async function advanceRun(runId: string, deps: AdvanceDeps = {}): Promise<{ advanced: boolean; reason?: string }> {
  const run = await claimRun(runId, STAGE_LEASE_SECONDS);
  if (!run) return { advanced: false, reason: "busy_or_finished" };
  const state = run.state;
  const stage = run.current_stage;
  let provider: ResearchProvider | null = null;
  try {
    if (stage === "discovery" || stage === "oauth_research" || stage === "approval_research" || stage === "drafting") {
      await assertBudget(); // every paid stage re-checks the daily spend budget
      provider = (deps.provider ?? getResearchProvider)();
    }
    const usageBefore = { ...state.usage };
    const t0 = Date.now();
    let out: StageOutcome;
    switch (stage) {
      case "discovery":
        out = await stageDiscovery(run, provider!, state);
        break;
      case "oauth_research":
      case "approval_research":
        out = await stageResearch(run, provider!, state, stage);
        break;
      case "investigation":
        out = await stageInvestigation(run, state, deps.investigate ?? investigate);
        break;
      case "drafting":
        out = await stageDrafting(run, provider!, state);
        break;
      case "verification":
        out = await stageVerification(run, state);
        break;
      default:
        await saveRunProgress(runId, { state, stage: "done", status: "completed" });
        return { advanced: false, reason: "done" };
    }
    out.state.stageMetrics = [
      ...(out.state.stageMetrics ?? []),
      { stage, ms: Date.now() - t0, usage: diffUsage(out.state.usage, usageBefore), provider: provider?.name ?? null, at: new Date().toISOString() },
    ];
    await saveRunProgress(runId, { state: out.state, stage: out.next, status: out.status, error: out.error ?? null, guideId: out.guideId ?? null });
    return { advanced: true };
  } catch (e) {
    const message =
      e instanceof LimitError
        ? e.message
        : e instanceof ResearchConfigError
          ? "Live research is unavailable: the server has no ANTHROPIC_API_KEY configured. Existing guides still work."
          : e instanceof ResearchProviderError
            ? e.message
            : `Unexpected error during ${stage}: ${(e as Error).message}`;
    state.failedStage = stage;
    await addEvent(runId, {
      stage,
      action: "Stage failed",
      status: "failed",
      observation: message,
      humanAction: e instanceof ResearchProviderError && !e.retryable ? null : "Retry the run — it resumes from this stage.",
    });
    await saveRunProgress(runId, { state, stage, status: "failed", error: message });
    return { advanced: false, reason: "failed" };
  }
}
