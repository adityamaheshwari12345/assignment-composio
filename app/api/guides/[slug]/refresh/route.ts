import { contextKey, getGuideBySlug } from "@/lib/db/repo";
import { createRun } from "@/lib/db/runs";
import { assertCanRefresh, assertCanStartRun, findActiveDuplicate } from "@/lib/security/limits";
import { handleError, json, requesterHash } from "@/lib/api/http";

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    if (!process.env.ANTHROPIC_API_KEY)
      return json({ error: "Live research is unavailable: ANTHROPIC_API_KEY is not configured on the server." }, 503);
    const { slug } = await ctx.params;
    const found = await getGuideBySlug(slug);
    if (!found) return json({ error: "Guide not found" }, 404);
    const g = found.guide;
    const query = g.app.website ?? g.app.name;
    const dup = await findActiveDuplicate({ query, distributionType: g.context.distributionType, requestedPermissions: g.context.requestedScopes, refreshOfSlug: found.slug });
    if (dup) return json({ runId: dup, researchUrl: `/research/${dup}`, deduplicated: true });
    await assertCanRefresh(found.appSlug, contextKey(g.context.distributionType, g.context.requestedScopes));
    const who = requesterHash(req);
    await assertCanStartRun(who);
    const runId = await createRun(
      {
        query,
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
