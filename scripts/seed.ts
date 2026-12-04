/* Load researched seed guides into the database (versioned; re-running creates a new version only if content changed).
 * Usage: npm run db:seed */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { GuideDraftSchema } from "../lib/schemas/guide";
import { finalizeGuide } from "../lib/scoring";
import { getGuideBySlug, saveGuide } from "../lib/db/repo";
import { getPool } from "../lib/db";

async function main() {
  const dir = path.join(process.cwd(), "data/seed-guides");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
    const draft = GuideDraftSchema.parse(JSON.parse(readFileSync(path.join(dir, f), "utf8")));
    const guide = finalizeGuide(draft);
    const current = await getGuideBySlug(guide.app.slug);
    if (current && JSON.stringify(current.guide) === JSON.stringify(guide)) {
      console.log(`= ${f}: unchanged (${current.slug})`);
      continue;
    }
    const saved = await saveGuide(guide);
    console.log(`+ ${f}: ${saved.slug} — ${guide.computed.difficultyLabel} ${guide.computed.difficultyScore ?? ""} · coverage ${guide.computed.evidenceCoverage}%`);
  }
  await getPool().end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
