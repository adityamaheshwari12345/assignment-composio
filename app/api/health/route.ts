import { connection } from "next/server";
import { dataSource } from "@/lib/db";
import { json } from "@/lib/api/http";

/** Public readiness check. Reports which capabilities are configured; never returns secrets or connection details. */
export async function GET() {
  await connection();
  const source = await dataSource().catch(() => "bundled" as const);
  return json({
    guides: "available",
    database: source === "database" ? "connected" : "unavailable (serving bundled guides)",
    liveResearch: source === "database" && process.env.ANTHROPIC_API_KEY ? "available" : "unavailable",
    researchModel: process.env.RESEARCH_MODEL || "claude-opus-5-5",
  });
}
