import { query } from "@/lib/db";
import { addEvent, getRun } from "@/lib/db/runs";
import { handleError, json } from "@/lib/api/http";
import { assertCanRetry } from "@/lib/security/limits";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const run = await getRun(id);
    if (!run) return json({ error: "Research run not found" }, 404);
    if (run.status !== "failed") return json({ error: "Only failed runs can be retried" }, 409);
    await assertCanRetry(id); // max retries per run + daily spend budget
    await query(`update research_runs set status='queued', error_message=null, locked_until=null where id=$1`, [id]);
    await addEvent(id, { stage: run.current_stage, action: `Retrying from stage "${run.current_stage}"`, status: "info" });
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
