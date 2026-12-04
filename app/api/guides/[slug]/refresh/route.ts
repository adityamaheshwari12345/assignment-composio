import { getGuideBySlug } from "@/lib/db/repo";
import { createRun, countRecentRuns } from "@/lib/db/runs";
import { handleError, json, requesterHash } from "@/lib/api/http";

const LIMIT = Number(process.env.RESEARCH_RATE_LIMIT_PER_HOUR ?? 5);

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    if (!process.env.ANTHROPIC_API_KEY)
      return json({ error: "Live research is unavailable: ANTHROPIC_API_KEY is not configured on the server." }, 503);
    const { slug } = await ctx.params;
    const found = await getGuideBySlug(slug);
    if (!found) return json({ error: "Guide not found" }, 404);
    const who = requesterHash(req);
    if ((await countRecentRuns(who)) >= LIMIT) return json({ error: `Rate limit: max ${LIMIT} research runs per hour.` }, 429);
    const g = found.guide;
    const runId = await createRun(
      {
        query: g.app.website ?? g.app.name,
        useCase: g.context.useCase,
        distributionType: g.context.distributionType,
        requestedPermissions: g.context.requestedScopes,
        isDefaultContext: g.context.isDefaultContext,
      },
      { requesterHash: who, refreshOfSlug: found.slug },
    );
    return json({ runId, researchUrl: `/research/${runId}` }, 201);
  } catch (e) {
    return handleError(e);
  }
}
