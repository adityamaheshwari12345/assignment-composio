import { createHash } from "node:crypto";
import { isDatabaseUnavailable } from "@/lib/db";
import { LimitError } from "@/lib/security/limits";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

export function requesterHash(req: Request) {
  // On Vercel, x-vercel-forwarded-for / x-forwarded-for are set by the edge (client-supplied values are overwritten).
  const ip =
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local";
  return createHash("sha256").update(`oauth-nav:${ip}`).digest("hex").slice(0, 32);
}

export function handleError(e: unknown) {
  if (e instanceof LimitError) return json({ error: e.message }, e.status);
  if (isDatabaseUnavailable(e))
    return json({ error: "Offline mode: the database is unavailable, so new research and refreshes are disabled. All published guides still work." }, 503);
  console.error(e);
  return json({ error: "Internal error" }, 500);
}
