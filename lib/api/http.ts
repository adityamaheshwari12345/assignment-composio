import { createHash } from "node:crypto";
import { DatabaseNotConfiguredError } from "@/lib/db";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

export function requesterHash(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  return createHash("sha256").update(`oauth-nav:${ip}`).digest("hex").slice(0, 32);
}

export function handleError(e: unknown) {
  if (e instanceof DatabaseNotConfiguredError) return json({ error: "Database is not configured (DATABASE_URL)." }, 503);
  console.error(e);
  return json({ error: "Internal error" }, 500);
}
