/* Benchmark one research run with a given model against an isolated database. Spends real API credits.
 * Usage: DATABASE_URL=postgres://localhost/oauth_navigator_bench_x npx tsx --env-file=.env.local scripts/benchmark.ts <model> <query>
 * Writes docs/benchmarks/<query>-<model>.json with per-stage time/tokens/tool use, cost at list price, and the guide. */
import { readFileSync, writeFileSync } from "node:fs";
import { query, getPool } from "../lib/db";
import { advanceRun } from "../lib/agents/orchestrator";
import { createRun, getRun, getEvents } from "../lib/db/runs";
import { getGuideBySlug } from "../lib/db/repo";
import { getResearchProvider } from "../lib/ai/anthropic";
import type { Usage } from "../lib/ai/provider";

// USD per million tokens / per search, from https://platform.claude.com/docs/en/about-claude/pricing (read 2026-12-04).
const PRICES: Record<string, { in: number; out: number; cacheRead: number; cacheWrite5m: number }> = {
  "claude-opus-5-5": { in: 4, out: 20, cacheRead: 0.2, cacheWrite5m: 5 },
  "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.1, cacheWrite5m: 2.5 },
};
const SEARCH_USD = 10 / 1000;

export function costUsd(model: string, u: Usage) {
  const p = PRICES[model];
  if (!p) return null;
  return (
    (u.inputTokens * p.in + u.outputTokens * p.out + (u.cacheReadTokens ?? 0) * p.cacheRead + (u.cacheWriteTokens ?? 0) * p.cacheWrite5m) / 1e6 +
    (u.webSearchRequests ?? 0) * SEARCH_USD
  );
}

async function main() {
  const [model, q] = process.argv.slice(2);
  if (!model || !q) throw new Error("usage: benchmark.ts <model> <query>");
  if (!/bench/.test(process.env.DATABASE_URL ?? "")) throw new Error("Refusing to run outside a *bench* database");
  await query(readFileSync("supabase/migrations/0001_init.sql", "utf8"));
  const id = await createRun(
    { query: q, useCase: "AI agent acting on behalf of multiple external users (multi-tenant SaaS)", distributionType: "public", requestedPermissions: [], isDefaultContext: true },
    { requesterHash: "benchmark" },
  );
  const t0 = Date.now();
  for (let i = 0; i < 12; i++) {
    const r = await advanceRun(id, { provider: () => getResearchProvider({ model }) });
    const run = await getRun(id);
    console.log(`[${model}] ${run?.current_stage} ${run?.status} ${r.reason ?? ""} ${run?.error_message ?? ""}`);
    if (!r.advanced) break;
  }
  const run = (await getRun(id))!;
  const wallMs = Date.now() - t0;
  const found = run.state.guideSlug ? await getGuideBySlug(run.state.guideSlug) : null;
  const stages = (run.state.stageMetrics ?? []).map((m) => ({ ...m, costUsd: costUsd(model, m.usage) }));
  const result = {
    model, query: q, runId: id, status: run.status, error: run.error_message, wallMs,
    usage: run.state.usage, costUsd: costUsd(model, run.state.usage), stages,
    registry: { total: run.state.registry.length, fetched: run.state.registry.filter((r) => r.kind === "fetched").length },
    events: (await getEvents(id)).length,
    computed: found?.guide.computed ?? null,
    guide: found?.guide ?? null,
  };
  const file = `docs/benchmarks/${q.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${model}.json`;
  writeFileSync(file, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify({ model, status: run.status, wallMs, usage: run.state.usage, costUsd: result.costUsd, computed: result.computed }, null, 1));
  console.log(`→ ${file}`);
  await getPool().end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
