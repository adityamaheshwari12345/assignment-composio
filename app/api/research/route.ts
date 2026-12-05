import { z } from "zod";
import { findExistingGuide, slugify } from "@/lib/db/repo";
import { createRun } from "@/lib/db/runs";
import { assertCanStartRun, findActiveDuplicate } from "@/lib/security/limits";
import { assertSafeUrlShape } from "@/lib/security/safe-fetch";
import { handleError, json, requesterHash } from "@/lib/api/http";

export const DEFAULT_USE_CASE = "AI agent acting on behalf of multiple external users (multi-tenant SaaS)";

const Body = z.object({
  query: z.string().trim().min(2).max(200),
  useCase: z.string().trim().max(300).optional().default(""),
  distributionType: z.enum(["internal", "public", "marketplace", "unspecified"]).optional().default("public"),
  requestedPermissions: z.array(z.string().trim().min(1).max(200)).max(20).optional().default([]),
});

export async function POST(req: Request) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Invalid request", issues: parsed.error.issues.map((i) => i.message) }, 400);
    const input = parsed.data;
    const looksLikeUrl = /^https?:\/\//i.test(input.query) || /^[\w-]+(\.[\w-]+)+(\/|$)/.test(input.query);
    if (looksLikeUrl) {
      try {
        assertSafeUrlShape(/^https?:/i.test(input.query) ? input.query : `https://${input.query}`);
      } catch (e) {
        return json({ error: `That URL can't be researched: ${(e as Error).message}` }, 400);
      }
    }
    // Fast path: an existing guide for the same app + distribution + permissions.
        const candidate = slugify(looksLikeUrl ? input.query.replace(/^https?:\/\//i, "").replace(/^www\./, "").split(".")[0] : input.query);
    const existing = await findExistingGuide(candidate, input.distributionType, input.requestedPermissions);
    if (existing) return json({ existingGuide: true, guideUrl: `/guides/${existing}` });

    if (!process.env.ANTHROPIC_API_KEY)
      return json({ error: "Live research is unavailable: ANTHROPIC_API_KEY is not configured on the server. Pre-built guides still work." }, 503);
    // Same request already in flight (from anyone): join it instead of paying for a second run.
    const dup = await findActiveDuplicate(input);
    if (dup) return json({ runId: dup, researchUrl: `/research/${dup}`, deduplicated: true });
    const who = requesterHash(req);
    await assertCanStartRun(who); // per-requester hourly limit, global daily run cap, daily spend budget
    const runId = await createRun(
      {
        query: input.query,
        useCase: input.useCase || DEFAULT_USE_CASE,
        distributionType: input.distributionType,
        requestedPermissions: input.requestedPermissions,
        isDefaultContext: !input.useCase,
      },
      { requesterHash: who },
    );
    return json({ runId, researchUrl: `/research/${runId}` }, 201);
  } catch (e) {
    return handleError(e);
  }
}
