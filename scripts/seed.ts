/* Seed the database. Idempotent — safe to run repeatedly.
 *  1. data/seed-guides/*.json      manually researched guides (new version only if content changed)
 *  2. data/generated-guides/*.json AI-generated guides exported from a live database, with their exact slugs,
 *                                  version history, timestamps and research-run logs (existing slugs are skipped)
 * Usage: npm run db:seed   (production: DATABASE_URL=... DATABASE_SSL=true npx tsx scripts/seed.ts) */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { GuideDraftSchema } from "../lib/schemas/guide";
import { finalizeGuide } from "../lib/scoring";
import { getGuideBySlug, saveGuide } from "../lib/db/repo";
import { getPool } from "../lib/db";
import { GuideArchiveSchema, importArchive } from "../lib/db/archive";

/** Key-order-independent JSON (Postgres jsonb does not preserve key order). */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

async function main() {
  const dir = path.join(process.cwd(), "data/seed-guides");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
    const draft = GuideDraftSchema.parse(JSON.parse(readFileSync(path.join(dir, f), "utf8")));
    const guide = finalizeGuide(draft);
    const current = await getGuideBySlug(guide.app.slug);
    if (current && canonical(current.guide) === canonical(guide)) {
      console.log(`= ${f}: unchanged (${current.slug})`);
      continue;
    }
    const saved = await saveGuide(guide);
    console.log(`+ ${f}: ${saved.slug} — ${guide.computed.difficultyLabel} ${guide.computed.difficultyScore ?? ""} · coverage ${guide.computed.evidenceCoverage}%`);
  }
  const genDir = path.join(process.cwd(), "data/generated-guides");
  for (const f of readdirSync(genDir).filter((x) => x.endsWith(".json")).sort()) {
    const archive = GuideArchiveSchema.parse(JSON.parse(readFileSync(path.join(genDir, f), "utf8")));
    const { inserted, skipped } = await importArchive(archive);
    console.log(`${inserted.length ? "+" : "="} ${f}: inserted [${inserted.join(", ")}] skipped [${skipped.join(", ")}]`);
  }
  await getPool().end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
