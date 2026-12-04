import { advanceRun } from "@/lib/agents/orchestrator";
import { handleError, json } from "@/lib/api/http";

// Each call executes at most ONE pipeline stage and persists it before responding.
export const maxDuration = 300;

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Invalid id" }, 400);
    return json(await advanceRun(id));
  } catch (e) {
    return handleError(e);
  }
}
