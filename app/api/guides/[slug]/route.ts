import { getGuideBySlug } from "@/lib/db/repo";
import { handleError, json } from "@/lib/api/http";

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const found = await getGuideBySlug(slug);
    if (!found) return json({ error: "Guide not found" }, 404);
    return json(found);
  } catch (e) {
    return handleError(e);
  }
}
