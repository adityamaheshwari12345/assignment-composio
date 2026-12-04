import { getEvents } from "@/lib/db/runs";
import { handleError, json } from "@/lib/api/http";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Invalid id" }, 400);
    const after = Number(new URL(req.url).searchParams.get("after") ?? 0) || 0;
    return json({ events: await getEvents(id, after) });
  } catch (e) {
    return handleError(e);
  }
}
