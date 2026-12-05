/* Validate a seed guide JSON against GuideDraftSchema and check source references.
 * Usage: npx tsx scripts/validate-seed.ts data/seed-guides/github.json */
import { readFileSync } from "node:fs";
import { GuideDraftSchema } from "../lib/schemas/guide";

const file = process.argv[2];
if (!file) throw new Error("usage: validate-seed.ts <file>");
const json = JSON.parse(readFileSync(file, "utf8"));
const parsed = GuideDraftSchema.safeParse(json);
if (!parsed.success) {
  console.error("SCHEMA ERRORS:");
  for (const issue of parsed.error.issues.slice(0, 40)) console.error(" -", issue.path.join("."), issue.message);
  process.exit(1);
}
const ids = new Set(parsed.data.sources.map((s) => s.id));
const bad: string[] = [];
const walk = (v: unknown, path: string) => {
  if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
  else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      if (k === "sourceIds" && Array.isArray(x)) x.forEach((id) => !ids.has(id) && bad.push(`${path}.${k}: ${id}`));
      else walk(x, `${path}.${k}`);
    }
  }
};
walk(parsed.data, "$");
if (bad.length) {
  console.error("UNKNOWN SOURCE IDS:\n" + bad.join("\n"));
  process.exit(1);
}
const g = parsed.data;
console.log(`OK ${file}: ${g.sources.length} sources, ${g.setupSteps.length} steps, ${g.blockers.length} blockers`);
