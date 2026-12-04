import { query } from "@/lib/db";
import { costUsd } from "@/lib/ai/pricing";
import type { Usage } from "@/lib/ai/provider";

/**
 * Spending and abuse controls for paid research. All research entry points (new run, refresh, retry, and every
 * paid stage) go through these checks. Configure with env vars; defaults suit a public demo.
 */
export const LIMITS = {
  perRequesterPerHour: Number(process.env.RESEARCH_RATE_LIMIT_PER_HOUR ?? 5),
  globalRunsPerDay: Number(process.env.RESEARCH_GLOBAL_DAILY_RUN_LIMIT ?? 20),
  dailyBudgetUsd: Number(process.env.RESEARCH_DAILY_BUDGET_USD ?? 30),
  maxRetriesPerRun: Number(process.env.RESEARCH_MAX_RETRIES ?? 2),
  refreshCooldownHours: Number(process.env.RESEARCH_REFRESH_COOLDOWN_HOURS ?? 24),
  dedupeWindowMinutes: 30,
};

export class LimitError extends Error {
  constructor(message: string, readonly status = 429) {
    super(message);
  }
}

const MODEL = process.env.RESEARCH_MODEL || "claude-opus-5-5";

/** Spend at list price of runs started in the last 24 h (all requesters). Usage is persisted after every stage. */
export async function spentLast24hUsd(): Promise<number> {
  const rows = await query<{ usage: Usage | null }>(
    `select state->'usage' as usage from research_runs where started_at > now() - interval '24 hours'`,
  );
  return rows.reduce((sum, r) => sum + (r.usage ? costUsd(MODEL, r.usage) : 0), 0);
}

export async function assertBudget() {
  const spent = await spentLast24hUsd();
  if (spent >= LIMITS.dailyBudgetUsd)
    throw new LimitError(`The daily research budget ($${LIMITS.dailyBudgetUsd}) has been reached. Existing guides still work; try again tomorrow.`, 503);
}

/** Checks before creating any new paid run (new research or refresh). */
export async function assertCanStartRun(requesterHash: string) {
  const [{ mine, all }] = await query<{ mine: string; all: string }>(
    `select count(*) filter (where requester_hash=$1 and started_at > now() - interval '1 hour')::text as mine,
            count(*) filter (where started_at > now() - interval '24 hours')::text as all
       from research_runs`,
    [requesterHash],
  );
  if (Number(mine) >= LIMITS.perRequesterPerHour) throw new LimitError(`Rate limit: max ${LIMITS.perRequesterPerHour} research runs per hour.`);
  if (Number(all) >= LIMITS.globalRunsPerDay)
    throw new LimitError(`The service-wide limit of ${LIMITS.globalRunsPerDay} research runs per day has been reached. Existing guides still work.`, 503);
  await assertBudget();
}

/** An in-flight run for the same request (any requester) — reuse it instead of paying twice. */
export async function findActiveDuplicate(q: { query: string; distributionType: string; requestedPermissions: string[]; refreshOfSlug?: string | null }) {
  const perms = [...new Set(q.requestedPermissions.map((p) => p.trim().toLowerCase()))].sort();
  const rows = await query<{ id: string; requested_permissions: string[] }>(
    `select id, requested_permissions from research_runs
      where status in ('queued','running','needs_input')
        and started_at > now() - ($1 || ' minutes')::interval
        and lower(query)=lower($2) and distribution_type=$3 and coalesce(refresh_of_slug,'')=coalesce($4,'')
      order by started_at desc`,
    [String(LIMITS.dedupeWindowMinutes), q.query.trim(), q.distributionType, q.refreshOfSlug ?? null],
  );
  const same = rows.find((r) => JSON.stringify([...new Set((r.requested_permissions ?? []).map((p) => p.toLowerCase()))].sort()) === JSON.stringify(perms));
  return same?.id ?? null;
}

/** Refresh of a guide: at most one per cooldown window per app+context, and never while one is in flight. */
export async function assertCanRefresh(appSlug: string, contextKey: string) {
  const [latest] = await query<{ hours: number }>(
    `select extract(epoch from (now() - g.created_at))/3600 as hours
       from guides g join apps a on a.id=g.app_id where a.slug=$1 and g.context_key=$2 and g.is_latest limit 1`,
    [appSlug, contextKey],
  );
  if (latest && Number(latest.hours) < LIMITS.refreshCooldownHours) {
    const wait = Math.ceil(LIMITS.refreshCooldownHours - Number(latest.hours));
    throw new LimitError(`This guide was researched less than ${LIMITS.refreshCooldownHours} h ago. It can be refreshed again in about ${wait} h.`);
  }
}

export async function assertCanRetry(runId: string) {
  const [{ n }] = await query<{ n: string }>(
    `select count(*)::text as n from research_events where research_run_id=$1 and action like 'Retrying from stage%'`,
    [runId],
  );
  if (Number(n) >= LIMITS.maxRetriesPerRun)
    throw new LimitError(`This run has already been retried ${n} times. Start a new research request instead.`);
  await assertBudget();
}
