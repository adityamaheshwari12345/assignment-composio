import { query, withFallback } from "@/lib/db";
import { bundledGetEvents, bundledGetRun, bundledRecentRuns } from "@/lib/db/bundled";
import type { Usage } from "@/lib/ai/provider";
import type { RunInput } from "@/lib/agents/prompts";
import type { Discovery } from "@/lib/agents/discovery";
import type { RegistryEntry } from "@/lib/agents/verification";
import type { InvestigationResult } from "@/lib/agents/investigation";
import type { GuideDraft } from "@/lib/schemas/guide";

export const STAGES = [
  { key: "discovery", label: "Identify application & official docs" },
  { key: "oauth_research", label: "Research OAuth configuration" },
  { key: "approval_research", label: "Research approval, compliance & costs" },
  { key: "investigation", label: "Investigate developer portal" },
  { key: "drafting", label: "Draft structured guide" },
  { key: "verification", label: "Verify evidence, score & publish" },
] as const;
export type StageKey = (typeof STAGES)[number]["key"] | "done";

export type RunStatus = "queued" | "running" | "needs_input" | "completed" | "partial" | "failed" | "unsupported";

export type RunState = {
  input: RunInput;
  discovery?: Discovery;
  registry: RegistryEntry[];
  notes: Record<string, string>;
  investigation: InvestigationResult[];
  draft?: GuideDraft;
  usage: Usage;
  /** One entry per executed stage attempt: wall time and provider usage for that stage (successful attempts only). */
  stageMetrics?: { stage: string; ms: number; usage: Usage; provider: string | null; at: string }[];
  guideSlug?: string;
  failedStage?: string;
};

export type RunRow = {
  id: string;
  query: string;
  status: RunStatus;
  current_stage: StageKey;
  state: RunState;
  error_message: string | null;
  refresh_of_slug: string | null;
  locked_until: string | null;
  started_at: string;
  completed_at: string | null;
};

export type EventRow = {
  id: string;
  stage: string;
  action: string;
  status: "started" | "completed" | "blocked" | "failed" | "info" | "warning";
  source_url: string | null;
  observation: string | null;
  human_action: string | null;
  created_at: string;
};

export async function createRun(input: RunInput, opts: { requesterHash: string | null; refreshOfSlug?: string | null }) {
  const state: RunState = { input, registry: [], notes: {}, investigation: [], usage: { inputTokens: 0, outputTokens: 0 } };
  const rows = await query<{ id: string }>(
    `insert into research_runs (query, use_case, distribution_type, requested_permissions, status, current_stage, state, requester_hash, refresh_of_slug)
     values ($1,$2,$3,$4,'queued','discovery',$5,$6,$7) returning id`,
    [input.query, input.useCase, input.distributionType, input.requestedPermissions, JSON.stringify(state), opts.requesterHash, opts.refreshOfSlug ?? null],
  );
  return rows[0].id;
}

export async function getRun(id: string): Promise<RunRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withFallback(
    async () => (await query<RunRow>(`select * from research_runs where id=$1`, [id]))[0] ?? null,
    () => bundledGetRun(id),
  );
}

export async function getEvents(runId: string, afterId = 0): Promise<EventRow[]> {
  return withFallback(() => getEventsDb(runId, afterId), () => bundledGetEvents(runId, afterId));
}

async function getEventsDb(runId: string, afterId: number): Promise<EventRow[]> {
  return query<EventRow>(
    `select id::text, stage, action, status, source_url, observation, human_action, created_at
       from research_events where research_run_id=$1 and id > $2 order by id asc limit 500`,
    [runId, afterId],
  );
}

export async function addEvent(
  runId: string,
  e: { stage: string; action: string; status: EventRow["status"]; sourceUrl?: string | null; observation?: string | null; humanAction?: string | null },
) {
  await query(
    `insert into research_events (research_run_id, stage, action, status, source_url, observation, human_action) values ($1,$2,$3,$4,$5,$6,$7)`,
    [runId, e.stage, e.action, e.status, e.sourceUrl ?? null, e.observation?.slice(0, 2000) ?? null, e.humanAction ?? null],
  );
}

/** Acquire a lease so only one request executes a stage at a time. Returns null if busy or finished. */
export async function claimRun(id: string, seconds: number): Promise<RunRow | null> {
  const rows = await query<RunRow>(
    `update research_runs set locked_until = now() + ($2 || ' seconds')::interval, status='running', attempt = attempt + 1
      where id=$1 and status in ('queued','running') and (locked_until is null or locked_until < now())
      returning *`,
    [id, String(seconds)],
  );
  return rows[0] ?? null;
}

export async function saveRunProgress(
  id: string,
  patch: { state: RunState; stage: StageKey; status?: RunStatus; error?: string | null; guideId?: string | null; appId?: string | null },
) {
  const terminal = patch.status && !["queued", "running"].includes(patch.status);
  await query(
    `update research_runs set state=$2, current_stage=$3, status=coalesce($4, status), error_message=$5,
            guide_id=coalesce($6, guide_id), locked_until=null, completed_at=case when $7 then now() else completed_at end
      where id=$1`,
    [id, JSON.stringify(patch.state), patch.stage, patch.status ?? null, patch.error ?? null, patch.guideId ?? null, Boolean(terminal)],
  );
}

export async function countRecentRuns(requesterHash: string) {
  const rows = await query<{ n: string }>(
    `select count(*)::text as n from research_runs where requester_hash=$1 and started_at > now() - interval '1 hour'`,
    [requesterHash],
  );
  return Number(rows[0].n);
}

export async function recentRuns(limit = 8) {
  return withFallback(() => recentRunsDb(limit), () => bundledRecentRuns(limit));
}

async function recentRunsDb(limit: number) {
  return query<{ id: string; query: string; status: string; started_at: string; slug: string | null }>(
    `select r.id, r.query, r.status, r.started_at, g.slug from research_runs r left join guides g on g.id=r.guide_id
      order by r.started_at desc limit $1`,
    [limit],
  );
}
