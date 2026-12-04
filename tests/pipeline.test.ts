/**
 * Integration test of the research state machine against a real Postgres test database.
 * The research provider here is a TEST DOUBLE (scripted responses) so the pipeline's control flow,
 * persistence, verification and failure handling can be exercised without network or API cost.
 * Production code never uses it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { z } from "zod";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/oauth_navigator_test";

const { getPool, query } = await import("@/lib/db");
const { advanceRun } = await import("@/lib/agents/orchestrator");
const { createRun, getRun, getEvents } = await import("@/lib/db/runs");
const { getGuideBySlug } = await import("@/lib/db/repo");
const { DiscoverySchema } = await import("@/lib/agents/discovery");
const { ResearchProviderError } = await import("@/lib/ai/provider");
import type { ResearchProvider } from "@/lib/ai/provider";
import type { GuideDraft } from "@/lib/schemas/guide";

const seed: GuideDraft = JSON.parse(readFileSync("data/seed-guides/notion.json", "utf8"));

function fakeProvider(opts: { discovery: Partial<z.infer<typeof DiscoverySchema>>; failDraftTimes?: number; delayMs?: number }) {
  let draftCalls = 0;
  const p: ResearchProvider = {
    name: "test-double",
    async research() {
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
      return {
        notes: "Notes with URLs (test double).",
        sources: seed.sources.map((s) => ({ url: s.url, title: s.title, kind: "fetched" as const, text: `… ${s.excerpt} …`, retrievedAt: new Date().toISOString() })),
        toolCalls: [{ tool: "web_search" as const, input: "test query", status: "completed" as const, detail: "3 results" }],
        usage: { inputTokens: 10, outputTokens: 10 },
      };
    },
    async extract<S extends z.ZodType>(args: { schema: S }) {
      if (args.schema === (DiscoverySchema as unknown)) {
        const d = {
          status: "identified", appName: "Notion Test", slug: "notion-test", category: "Productivity",
          officialWebsite: "https://www.notion.so", developerDocsUrl: "https://developers.notion.com/docs/authorization",
          developerPortalUrl: "https://www.notion.so/my-integrations", appRegistrationUrl: null, oauthSupport: "supported",
          authMethods: ["OAuth 2.0"], hasPublicDeveloperDocs: true, candidates: [], summary: "Test app.", uncertainties: [],
          ...opts.discovery,
        };
        return { data: d as z.infer<S>, usage: { inputTokens: 1, outputTokens: 1 } };
      }
      draftCalls++;
      if (draftCalls <= (opts.failDraftTimes ?? 0)) throw new ResearchProviderError("The model returned output that did not match the schema.", true);
      const draft = structuredClone(seed);
      draft.sources.push({ id: "S99", title: "Hallucinated", url: "https://made-up.example/oauth", sourceType: "official_docs", accessedAt: "2026-12-04", excerpt: "x" });
      draft.setupSteps[0].sourceIds = ["S99"];
      draft.setupSteps[0].evidenceStatus = "documented";
      draft.generatedBy = "manual_research"; // pipeline must override
      // Return the model-facing wire format ("" instead of null for pipeline-normalised fields).
      const { investigationResults: _omit, ...rest } = draft;
      void _omit;
      const wire = {
        ...rest,
        app: { ...draft.app, website: draft.app.website ?? "", developerPortal: draft.app.developerPortal ?? "" },
        prerequisites: draft.prerequisites.map((p) => ({ ...p, condition: p.condition ?? "" })),
        setupSteps: draft.setupSteps.map((st) => ({ ...st, agentActionNote: st.agentActionNote ?? "" })),
        oauthConfiguration: { ...draft.oauthConfiguration, scopes: draft.oauthConfiguration.scopes.map((sc) => ({ ...sc, approvalImpact: sc.approvalImpact ?? "" })) },
      };
      return { data: wire as z.infer<S>, usage: { inputTokens: 1, outputTokens: 1 } };
    },
  };
  return () => p;
}
const noProbe = async () => [
  { action: "Open developer portal", url: "https://www.notion.so/my-integrations", method: "http_probe" as const, status: "blocked" as const, observation: "Login wall (test double)", humanAction: "Sign in", timestamp: new Date().toISOString() },
];

async function runToEnd(id: string, deps: Parameters<typeof advanceRun>[1]) {
  for (let i = 0; i < 10; i++) {
    const r = await advanceRun(id, deps);
    if (!r.advanced) break;
  }
  return getRun(id);
}

const input = { query: "Notion Test", useCase: "test", distributionType: "public" as const, requestedPermissions: [], isDefaultContext: true };

beforeAll(async () => {
  await query(readFileSync("supabase/migrations/0001_init.sql", "utf8"));
  await query("truncate apps, guides, sources, research_runs, research_events cascade");
});
afterAll(async () => {
  await getPool().end();
});

describe("research pipeline state machine", () => {
  it("runs all stages, verifies evidence and publishes a persistent guide", async () => {
    const id = await createRun(input, { requesterHash: "t" });
    const run = await runToEnd(id, { provider: fakeProvider({ discovery: {} }), investigate: noProbe });
    expect(run?.status).toBe("completed");
    expect(run?.current_stage).toBe("done");
    // Per-stage metrics: one entry per stage, with that stage's usage delta.
    expect(run!.state.stageMetrics?.map((m) => m.stage)).toEqual(["discovery", "oauth_research", "approval_research", "investigation", "drafting", "verification"]);
    const summed = run!.state.stageMetrics!.reduce((a, m) => a + m.usage.inputTokens, 0);
    expect(summed).toBe(run!.state.usage.inputTokens);
    const found = await getGuideBySlug(run!.state.guideSlug!);
    expect(found?.guide.generatedBy).toBe("ai_pipeline");
    expect(found?.guide.sources.some((s) => s.url.includes("made-up.example"))).toBe(false);
    expect(found?.guide.setupSteps[0].evidenceStatus).toBe("unverified");
    expect(found?.guide.corrections.some((c) => c.original.includes("made-up.example"))).toBe(true);
    expect(found?.guide.investigationResults[0].observation).toContain("test double");
    const events = await getEvents(id);
    expect(events.map((e) => e.stage)).toEqual(expect.arrayContaining(["discovery", "oauth_research", "approval_research", "investigation", "drafting", "verification"]));
  });

  it("reuses an existing guide for the same app and context instead of re-researching", async () => {
    const id = await createRun(input, { requesterHash: "t" });
    const run = await runToEnd(id, { provider: fakeProvider({ discovery: {} }), investigate: noProbe });
    expect(run?.status).toBe("completed");
    expect((await getEvents(id)).some((e) => e.action.includes("Existing guide"))).toBe(true);
  });

  it("stops for user input on ambiguous names", async () => {
    const id = await createRun({ ...input, query: "Mercury" }, { requesterHash: "t" });
    const run = await runToEnd(id, { provider: fakeProvider({ discovery: { status: "ambiguous", candidates: [{ name: "Mercury Bank", website: "https://mercury.com", description: "Banking" }, { name: "Mercury Parser", website: "https://example.org", description: "Lib" }] } }) });
    expect(run?.status).toBe("needs_input");
  });

  it("fails cleanly for unknown apps", async () => {
    const id = await createRun({ ...input, query: "zzqx nonexistent" }, { requesterHash: "t" });
    const run = await runToEnd(id, { provider: fakeProvider({ discovery: { status: "not_found" } }) });
    expect(run?.status).toBe("failed");
    expect(run?.error_message).toMatch(/couldn't identify/);
  });

  it("handles malformed AI output: fails at drafting, then retry resumes from that stage", async () => {
    const id = await createRun({ ...input, query: "Other", distributionType: "internal" }, { requesterHash: "t" });
    const deps = { provider: fakeProvider({ discovery: { slug: "notion-test-2", appName: "Notion Test 2" }, failDraftTimes: 1 }), investigate: noProbe };
    let run = await runToEnd(id, deps);
    expect(run?.status).toBe("failed");
    expect(run?.current_stage).toBe("drafting");
    await query(`update research_runs set status='queued', error_message=null where id=$1`, [id]);
    run = await runToEnd(id, deps);
    expect(run?.status).toBe("completed");
  });

  it("reports missing API credentials as a clear failure", async () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    const id = await createRun({ ...input, query: "Linear" }, { requesterHash: "t" });
    await advanceRun(id);
    const run = await getRun(id);
    expect(run?.status).toBe("failed");
    expect(run?.error_message).toMatch(/ANTHROPIC_API_KEY/);
    if (saved) process.env.ANTHROPIC_API_KEY = saved;
  });

  it("prevents two requests from executing the same stage concurrently", async () => {
    const id = await createRun({ ...input, query: "Concurrency" }, { requesterHash: "t" });
    const slow = fakeProvider({ discovery: { slug: "conc", appName: "Conc" }, delayMs: 400 });
    const [a, b] = await Promise.all([advanceRun(id, { provider: slow }), advanceRun(id, { provider: slow })]);
    expect([a.advanced, b.advanced].filter(Boolean)).toHaveLength(1);
    expect([a.reason, b.reason]).toContain("busy_or_finished");
    expect((await getRun(id))?.current_stage).toBe("oauth_research"); // exactly one stage advanced
  });
});

describe("generated-guide archives (production seed data)", () => {
  it("imports Asana and Linear with exact slugs, version history and run logs, idempotently", async () => {
    const { GuideArchiveSchema, importArchive } = await import("@/lib/db/archive");
    for (const app of ["asana", "linear"]) {
      const archive = GuideArchiveSchema.parse(JSON.parse(readFileSync(`data/generated-guides/${app}.json`, "utf8")));
      const first = await importArchive(archive);
      expect(first.inserted).toEqual(archive.versions.map((v) => v.slug));
      const second = await importArchive(archive);
      expect(second.inserted).toEqual([]);
      expect(second.skipped).toEqual(archive.versions.map((v) => v.slug));
    }
    const latest = await getGuideBySlug("linear");
    expect(latest?.slug).toBe("linear-v2");
    expect(latest?.versions.map((v) => v.slug)).toEqual(["linear-v2", "linear-v1"]);
    expect(latest?.runId).toBeTruthy();
    const v1 = await getGuideBySlug("linear-v1");
    expect(v1?.isLatest).toBe(false);
    expect(v1?.latestSlug).toBe("linear-v2");
    const asana = await getGuideBySlug("asana");
    expect(asana?.guide.generatedBy).toBe("ai_pipeline");
    expect(asana?.guide.computed.difficultyScore).toBe(42);
    const events = await getEvents(asana!.runId!);
    expect(events.length).toBeGreaterThan(20);
    const [{ n }] = await query<{ n: string }>(`select count(*)::text as n from guides where slug like 'asana%' or slug like 'linear%'`);
    expect(Number(n)).toBe(3);
  });
});

describe("spending and abuse controls", () => {
  const body = (q: string) =>
    new Request("http://localhost/api/research", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": `203.0.113.${Math.floor(Math.random() * 200)}` },
      body: JSON.stringify({ query: q }),
    });

  it("joins an in-flight run for the same request instead of starting a second paid run", async () => {
    process.env.ANTHROPIC_API_KEY ??= "test-key-not-used";
    const { POST } = await import("@/app/api/research/route");
    const a = await (await POST(body("Dedupe Test App"))).json();
    const b = await (await POST(body("dedupe test app"))).json();
    expect(a.runId).toBeTruthy();
    expect(b.runId).toBe(a.runId);
    expect(b.deduplicated).toBe(true);
  });

  it("enforces the per-requester hourly limit", async () => {
    const { assertCanStartRun, LIMITS } = await import("@/lib/security/limits");
    for (let i = 0; i < LIMITS.perRequesterPerHour; i++) await createRun({ ...input, query: `limit ${i}` }, { requesterHash: "busy-user" });
    await expect(assertCanStartRun("busy-user")).rejects.toThrow(/Rate limit/);
    await expect(assertCanStartRun("someone-else")).resolves.toBeUndefined();
  });

  it("stops paid stages and new runs when the daily budget is spent", async () => {
    const { assertCanStartRun } = await import("@/lib/security/limits");
    const id = await createRun({ ...input, query: "budget hog" }, { requesterHash: "x" });
    await query(`update research_runs set state = jsonb_set(state, '{usage}', '{"inputTokens": 20000000, "outputTokens": 0}') where id=$1`, [id]);
    await expect(assertCanStartRun("fresh-user")).rejects.toThrow(/daily research budget/);
    const victim = await createRun({ ...input, query: "blocked by budget" }, { requesterHash: "y" });
    const r = await advanceRun(victim, { provider: fakeProvider({ discovery: {} }), investigate: noProbe });
    expect(r.reason).toBe("failed");
    expect((await getRun(victim))?.error_message).toMatch(/daily research budget/);
    await query(`delete from research_runs where id=$1`, [id]);
  });

  it("caps retries per run", async () => {
    const { POST: retry } = await import("@/app/api/research/[id]/retry/route");
    const id = await createRun({ ...input, query: "flaky" }, { requesterHash: "z" });
    const ctx = { params: Promise.resolve({ id }) };
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      await query(`update research_runs set status='failed' where id=$1`, [id]);
      statuses.push((await retry(new Request("http://localhost", { method: "POST" }), ctx)).status);
    }
    expect(statuses).toEqual([200, 200, 429, 429]);
  });

  it("refuses to refresh a guide researched within the cooldown window", async () => {
    const { assertCanRefresh } = await import("@/lib/security/limits");
    const { contextKey } = await import("@/lib/db/repo");
    await expect(assertCanRefresh("notion-test", contextKey("public", []))).rejects.toThrow(/can be refreshed again/);
  });
});
