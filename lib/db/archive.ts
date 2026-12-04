import { createHash } from "node:crypto";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db";
import { contextKey } from "@/lib/db/repo";
import { GuideSchema } from "@/lib/schemas/guide";

/**
 * Archive format for AI-generated guides exported from a database (data/generated-guides/*.json).
 * Preserves the published guide exactly as verified (computed difficulty, evidence labels, investigation log),
 * its version/slug/timestamps, and the research run that produced it (inputs, notes, token usage, event log, and
 * a provenance registry of every retrieved document). Full fetched page text is NOT archived (third-party content);
 * each fetched document keeps its URL, title, retrieval time, text length and SHA-256 of the text the verifier saw.
 */
const RegistryArchiveEntry = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  kind: z.enum(["search_result", "fetched"]),
  retrievedAt: z.string(),
  official: z.boolean(),
  composio: z.boolean(),
  textLength: z.number().nullable(),
  textSha256: z.string().nullable(),
});

const EventArchive = z.object({
  stage: z.string(),
  action: z.string(),
  status: z.enum(["started", "completed", "blocked", "failed", "info", "warning"]),
  sourceUrl: z.string().nullable(),
  observation: z.string().nullable(),
  humanAction: z.string().nullable(),
  createdAt: z.string(),
});

export const GuideArchiveSchema = z.object({
  format: z.literal(1),
  exportedAt: z.string(),
  appSlug: z.string(),
  versions: z.array(
    z.object({
      slug: z.string(),
      version: z.number().int().positive(),
      status: z.enum(["published", "partial", "superseded"]),
      isLatest: z.boolean(),
      createdAt: z.string(),
      guide: GuideSchema,
      run: z
        .object({
          id: z.string().uuid(),
          query: z.string(),
          useCase: z.string().nullable(),
          distributionType: z.string(),
          requestedPermissions: z.array(z.string()),
          refreshOfSlug: z.string().nullable(),
          status: z.string(),
          startedAt: z.string(),
          completedAt: z.string().nullable(),
          state: z.object({
            input: z.unknown(),
            discovery: z.unknown(),
            notes: z.record(z.string(), z.string()),
            investigation: z.unknown(),
            usage: z.unknown(),
            guideSlug: z.string().nullable(),
            registry: z.array(RegistryArchiveEntry),
          }),
          events: z.array(EventArchive),
        })
        .nullable(),
    }),
  ),
});
export type GuideArchive = z.infer<typeof GuideArchiveSchema>;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Import an archive. Idempotent: versions whose slug already exists are skipped; runs are keyed by their original id. */
export async function importArchive(a: GuideArchive): Promise<{ inserted: string[]; skipped: string[] }> {
  const inserted: string[] = [];
  const skipped: string[] = [];
  const ordered = [...a.versions].sort((x, y) => x.version - y.version);
  for (const v of ordered) {
    const exists = await query(`select 1 from guides where slug=$1`, [v.slug]);
    if (exists.length) {
      skipped.push(v.slug);
      continue;
    }
    const g = v.guide;
    await withTransaction(async (c) => {
      const app = await c.query(
        `insert into apps (name, slug, website_url, developer_portal_url, category, oauth_supported, managed_oauth_status)
         values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (slug) do update set name=excluded.name, updated_at=now()
         returning id`,
        [g.app.name, a.appSlug, g.app.website, g.app.developerPortal, g.app.category, g.app.oauthSupport, g.managedOAuth.availability],
      );
      const appId: string = app.rows[0].id;
      const key = contextKey(g.context.distributionType, g.context.requestedScopes);
      if (v.isLatest) {
        await c.query(`update guides set is_latest=false, status='superseded', updated_at=now() where app_id=$1 and context_key=$2 and is_latest`, [appId, key]);
      }
      const ins = await c.query(
        `insert into guides (app_id, slug, version, status, is_latest, use_case, distribution_type, requested_scopes, context_key,
          difficulty_score, difficulty_label, difficulty_breakdown, active_setup_effort, time_to_test_connection, approval_wait,
          time_to_production, approval_requirements, guide_content_json, evidence_coverage, generated_by, last_verified_at, created_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) returning id`,
        [
          appId, v.slug, v.version, v.status, v.isLatest, g.context.useCase, g.context.distributionType, g.context.requestedScopes, key,
          g.computed.difficultyScore, g.computed.difficultyLabel, JSON.stringify(g.summary.difficultyBreakdown),
          JSON.stringify(g.summary.activeSetupEffort), JSON.stringify(g.summary.timeToTestConnection), JSON.stringify(g.summary.approvalWait),
          JSON.stringify(g.summary.timeToProduction), JSON.stringify(g.approval), JSON.stringify(g), g.computed.evidenceCoverage,
          g.generatedBy, g.lastVerifiedAt, v.createdAt,
        ],
      );
      const guideId: string = ins.rows[0].id;
      for (const s of g.sources) {
        await c.query(
          `insert into sources (guide_id, source_key, title, url, source_type, retrieved_excerpt, accessed_at) values ($1,$2,$3,$4,$5,$6,$7)
           on conflict (guide_id, source_key) do nothing`,
          [guideId, s.id, s.title, s.url, s.sourceType, s.excerpt, s.accessedAt],
        );
      }
      if (v.run) {
        const r = v.run;
        const run = await c.query(
          `insert into research_runs (id, query, use_case, distribution_type, requested_permissions, app_id, guide_id, refresh_of_slug,
             status, current_stage, state, attempt, started_at, completed_at)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'verification',$10,0,$11,$12)
           on conflict (id) do nothing returning id`,
          [r.id, r.query, r.useCase, r.distributionType, r.requestedPermissions, appId, guideId, r.refreshOfSlug, r.status,
           JSON.stringify(r.state), r.startedAt, r.completedAt],
        );
        if (run.rows.length) {
          for (const e of r.events) {
            await c.query(
              `insert into research_events (research_run_id, stage, action, status, source_url, observation, human_action, created_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8)`,
              [r.id, e.stage, e.action, e.status, e.sourceUrl, e.observation, e.humanAction, e.createdAt],
            );
          }
        }
      }
    });
    inserted.push(v.slug);
  }
  return { inserted, skipped };
}
