import { getRun, STAGES } from "@/lib/db/runs";
import { handleError, json } from "@/lib/api/http";

/** Public run status. Internal state (fetched page text, raw notes) is NOT exposed. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const run = await getRun(id);
    if (!run) return json({ error: "Research run not found" }, 404);
    return json({
      id: run.id,
      query: run.query,
      status: run.status,
      currentStage: run.current_stage,
      stages: STAGES,
      error: run.error_message,
      guideSlug: run.state.guideSlug ?? null,
      candidates: run.status === "needs_input" ? run.state.discovery?.candidates ?? [] : [],
      input: run.state.input,
      sourcesRetrieved: run.state.registry.length,
      busy: Boolean(run.locked_until && new Date(run.locked_until) > new Date()),
      startedAt: run.started_at,
      completedAt: run.completed_at,
    });
  } catch (e) {
    return handleError(e);
  }
}
