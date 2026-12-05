/* Export AI-generated guides (all versions + their research runs) from the database into data/generated-guides/<app>.json.
 * Usage: npx tsx --env-file=.env.local scripts/export-generated.ts asana linear */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { query, getPool } from "../lib/db";
import { GuideArchiveSchema, sha256, type GuideArchive } from "../lib/db/archive";
import type { RegistryEntry } from "../lib/agents/verification";

type EventStatus = NonNullable<GuideArchive["versions"][number]["run"]>["events"][number]["status"];

const iso = (d: unknown) => (d == null ? null : new Date(d as string).toISOString());

async function main() {
  const apps = process.argv.slice(2);
  if (!apps.length) throw new Error("Pass app slugs, e.g. asana linear");
  for (const appSlug of apps) {
    const guides = await query<{ id: string; slug: string; version: number; status: string; is_latest: boolean; created_at: string; guide_content_json: unknown }>(
      `select g.id, g.slug, g.version, g.status, g.is_latest, g.created_at, g.guide_content_json
         from guides g join apps a on a.id=g.app_id where a.slug=$1 and g.generated_by='ai_pipeline' order by g.version`,
      [appSlug],
    );
    const versions: GuideArchive["versions"] = [];
    for (const g of guides) {
      const runs = await query<Record<string, unknown> & { state: Record<string, unknown> }>(
        `select * from research_runs where guide_id=$1 order by started_at desc limit 1`,
        [g.id],
      );
      const r = runs[0];
      let run: GuideArchive["versions"][number]["run"] = null;
      if (r) {
        const events = await query<Record<string, unknown>>(
          `select stage, action, status, source_url, observation, human_action, created_at from research_events where research_run_id=$1 order by id`,
          [r.id],
        );
        const registry = ((r.state.registry as RegistryEntry[]) ?? []).map((e) => ({
          id: e.id, url: e.url, title: e.title, kind: e.kind, retrievedAt: e.retrievedAt, official: e.official, composio: e.composio,
          textLength: e.text == null ? null : e.text.length,
          textSha256: e.text == null ? null : sha256(e.text),
        }));
        run = {
          id: r.id as string,
          query: r.query as string,
          useCase: (r.use_case as string) ?? null,
          distributionType: r.distribution_type as string,
          requestedPermissions: (r.requested_permissions as string[]) ?? [],
          refreshOfSlug: (r.refresh_of_slug as string) ?? null,
          status: r.status as string,
          startedAt: iso(r.started_at)!,
          completedAt: iso(r.completed_at),
          state: {
            input: r.state.input ?? null,
            discovery: r.state.discovery ?? null,
            notes: (r.state.notes as Record<string, string>) ?? {},
            investigation: r.state.investigation ?? null,
            usage: r.state.usage ?? null,
            guideSlug: (r.state.guideSlug as string) ?? null,
            registry,
          },
          events: events.map((e) => ({
            stage: e.stage as string, action: e.action as string, status: e.status as EventStatus,
            sourceUrl: (e.source_url as string) ?? null, observation: (e.observation as string) ?? null,
            humanAction: (e.human_action as string) ?? null, createdAt: iso(e.created_at)!,
          })),
        };
      }
      versions.push({
        slug: g.slug, version: g.version, status: g.status as "published" | "partial" | "superseded", isLatest: g.is_latest,
        createdAt: iso(g.created_at)!, guide: g.guide_content_json as GuideArchive["versions"][number]["guide"], run,
      });
    }
    if (!versions.length) throw new Error(`No AI-generated guides for ${appSlug}`);
    const archive = GuideArchiveSchema.parse({ format: 1, exportedAt: new Date().toISOString(), appSlug, versions });
    const file = path.join(process.cwd(), "data/generated-guides", `${appSlug}.json`);
    writeFileSync(file, JSON.stringify(archive, null, 2) + "\n");
    console.log(`${appSlug}: ${versions.map((v) => `${v.slug}${v.isLatest ? "*" : ""} (${v.run?.events.length ?? 0} events, ${v.run?.state.registry.length ?? 0} docs)`).join(", ")} → ${path.relative(process.cwd(), file)}`);
  }
  await getPool().end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
