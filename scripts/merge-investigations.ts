/* Merge local Playwright investigation results into seed guides (replacing earlier playwright entries).
 * Usage: npx tsx scripts/merge-investigations.ts */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { GuideDraftSchema } from "../lib/schemas/guide";

for (const app of ["github", "notion", "slack", "gmail"]) {
  const invPath = `data/investigations/${app}.json`;
  if (!existsSync(invPath)) continue;
  const seedPath = `data/seed-guides/${app}.json`;
  const seed = JSON.parse(readFileSync(seedPath, "utf8"));
  const inv = JSON.parse(readFileSync(invPath, "utf8"));
  const pw = inv.results.map(({ _text, ...r }: Record<string, unknown>) => (void _text, r));
  seed.investigationResults = [...seed.investigationResults.filter((r: { method: string }) => r.method !== "playwright"), ...pw];
  GuideDraftSchema.parse(seed);
  writeFileSync(seedPath, JSON.stringify(seed, null, 2) + "\n");
  console.log(`${app}: ${pw.length} playwright results merged (${seed.investigationResults.length} total)`);
}
