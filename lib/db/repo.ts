import { createHash } from "node:crypto";
import { query, withFallback, withTransaction } from "@/lib/db";
import { bundledFindExistingGuide, bundledGetGuideBySlug, bundledListApps, bundledRecentGuides } from "@/lib/db/bundled";
import { GuideSchema, type Guide } from "@/lib/schemas/guide";

export type Distribution = Guide["context"]["distributionType"];

/** Guides are only interchangeable when distribution model and requested permissions match. */
export function contextKey(distribution: Distribution, scopes: string[]) {
  const s = [...new Set(scopes.map((x) => x.trim().toLowerCase()).filter(Boolean))].sort();
  return `${distribution}|${s.join(",")}`;
}

export function slugify(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "app";
}

export type GuideRow = {
  id: string;
  slug: string;
  version: number;
  status: string;
  is_latest: boolean;
  context_key: string;
  guide_content_json: unknown;
  app_slug: string;
  created_at: string;
};

export type AppListItem = {
  appSlug: string;
  name: string;
  category: string;
  logoUrl: string | null;
  websiteUrl: string | null;
  managedOAuth: string;
  oauthSupported: string;
  guideSlug: string;
  difficultyLabel: string;
  difficultyScore: number | null;
  activeEffort: Guide["summary"]["activeSetupEffort"];
  approvalRequired: Guide["summary"]["approvalRequired"];
  evidenceCoverage: number;
  lastVerifiedAt: string;
  generatedBy: string;
  distributionType: string;
  createdAt: string;
};

export async function saveGuide(guide: Guide): Promise<{ guideId: string; slug: string; version: number }> {
  GuideSchema.parse(guide);
  const appSlug = slugify(guide.app.slug || guide.app.name);
  const key = contextKey(guide.context.distributionType, guide.context.requestedScopes);
  return withTransaction(async (c) => {
    const app = await c.query(
      `insert into apps (name, slug, website_url, developer_portal_url, category, oauth_supported, managed_oauth_status)
       values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (slug) do update set name=excluded.name, website_url=coalesce(excluded.website_url, apps.website_url),
         developer_portal_url=coalesce(excluded.developer_portal_url, apps.developer_portal_url), category=excluded.category,
         oauth_supported=excluded.oauth_supported, managed_oauth_status=excluded.managed_oauth_status, updated_at=now()
       returning id`,
      [guide.app.name, appSlug, guide.app.website, guide.app.developerPortal, guide.app.category, guide.app.oauthSupport, guide.managedOAuth.availability],
    );
    const appId: string = app.rows[0].id;
    const prev = await c.query(
      `select coalesce(max(version),0) as v from guides where app_id=$1 and context_key=$2`,
      [appId, key],
    );
    const version = Number(prev.rows[0].v) + 1;
    const ctxSuffix = key === "public|" ? "" : `-${createHash("sha1").update(key).digest("hex").slice(0, 6)}`;
    const slug = `${appSlug}${ctxSuffix}-v${version}`;
    await c.query(`update guides set is_latest=false, status='superseded', updated_at=now() where app_id=$1 and context_key=$2 and is_latest`, [appId, key]);
    const partial = !guide.computed.difficultyComplete || guide.app.oauthSupport !== "supported";
    const ins = await c.query(
      `insert into guides (app_id, slug, version, status, is_latest, use_case, distribution_type, requested_scopes, context_key,
        difficulty_score, difficulty_label, difficulty_breakdown, active_setup_effort, time_to_test_connection, approval_wait,
        time_to_production, approval_requirements, guide_content_json, evidence_coverage, generated_by, last_verified_at)
       values ($1,$2,$3,$4,true,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) returning id`,
      [
        appId, slug, version, partial ? "partial" : "published", guide.context.useCase, guide.context.distributionType,
        guide.context.requestedScopes, key, guide.computed.difficultyScore, guide.computed.difficultyLabel,
        JSON.stringify(guide.summary.difficultyBreakdown), JSON.stringify(guide.summary.activeSetupEffort),
        JSON.stringify(guide.summary.timeToTestConnection), JSON.stringify(guide.summary.approvalWait),
        JSON.stringify(guide.summary.timeToProduction), JSON.stringify(guide.approval), JSON.stringify(guide),
        guide.computed.evidenceCoverage, guide.generatedBy, safeDate(guide.lastVerifiedAt),
      ],
    );
    const guideId: string = ins.rows[0].id;
    for (const s of guide.sources) {
      await c.query(
        `insert into sources (guide_id, source_key, title, url, source_type, retrieved_excerpt, accessed_at) values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (guide_id, source_key) do nothing`,
        [guideId, s.id, s.title, s.url, s.sourceType, s.excerpt, safeDate(s.accessedAt)],
      );
    }
    return { guideId, slug, version };
  });
}

function safeDate(d: string) {
  // Date-only strings are calendar dates: pin to UTC so they never shift a day across time zones.
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00Z` : d);
  return Number.isNaN(t) ? new Date().toISOString() : new Date(t).toISOString();
}

/**
 * Resolve a shareable slug. Exact guide slugs are permanent (versioned).
 * An app slug (e.g. `gmail`) resolves to the latest default-context guide for that app.
 */
export async function getGuideBySlug(slug: string) {
  return withFallback(() => getGuideBySlugDb(slug), () => bundledGetGuideBySlug(slug));
}

async function getGuideBySlugDb(slug: string) {
  const rows = await query<GuideRow>(
    `select g.id, g.slug, g.version, g.status, g.is_latest, g.context_key, g.guide_content_json, a.slug as app_slug, g.created_at
       from guides g join apps a on a.id=g.app_id
      where g.slug=$1
         or (a.slug=$1 and g.is_latest)
      order by (g.slug=$1) desc, (g.context_key='public|') desc, g.created_at desc limit 1`,
    [slug],
  );
  const row = rows[0];
  if (!row) return null;
  const guide = GuideSchema.parse(row.guide_content_json);
  const latest = row.is_latest
    ? null
    : (
        await query<{ slug: string }>(
          `select g.slug from guides g join apps a on a.id=g.app_id where a.slug=$1 and g.context_key=$2 and g.is_latest limit 1`,
          [row.app_slug, row.context_key],
        )
      )[0]?.slug ?? null;
  const versions = await query<{ slug: string; version: number; created_at: string; generated_by: string }>(
    `select g.slug, g.version, g.created_at, g.generated_by from guides g join apps a on a.id=g.app_id
      where a.slug=$1 and g.context_key=$2 order by g.version desc limit 10`,
    [row.app_slug, row.context_key],
  );
  const runId =
    (await query<{ id: string }>(`select id from research_runs where guide_id=$1 order by started_at desc limit 1`, [row.id]))[0]?.id ?? null;
  return { guide, slug: row.slug, version: row.version, status: row.status, isLatest: row.is_latest, latestSlug: latest, appSlug: row.app_slug, versions, runId: runId as string | null };
}

/**
 * Does an existing guide satisfy this request? Same app AND same distribution model.
 * If the developer named specific permissions, the permission set must match exactly;
 * if they named none, any latest guide for that distribution model is acceptable.
 */
export async function findExistingGuide(appSlug: string, distribution: Distribution, scopes: string[]) {
  return withFallback(() => findExistingGuideDb(appSlug, distribution, scopes), () => bundledFindExistingGuide(appSlug, distribution, scopes));
}

async function findExistingGuideDb(appSlug: string, distribution: Distribution, scopes: string[]) {
  const key = contextKey(distribution, scopes);
  const rows = await query<{ slug: string }>(
    `select g.slug from guides g join apps a on a.id=g.app_id
      where a.slug=$1 and g.is_latest and g.distribution_type=$2 and ($3::boolean or g.context_key=$4)
      order by (g.context_key=$4) desc, g.created_at desc limit 1`,
    [appSlug, distribution, scopes.length === 0, key],
  );
  return rows[0]?.slug ?? null;
}

/** One row per app: its most recently created latest guide (default context preferred). */
export async function listApps(): Promise<AppListItem[]> {
  return withFallback(listAppsDb, bundledListApps);
}

async function listAppsDb(): Promise<AppListItem[]> {
  const rows = await query<{
    app_slug: string; name: string; category: string; logo_url: string | null; website_url: string | null;
    managed_oauth_status: string; oauth_supported: string; slug: string; difficulty_label: string;
    difficulty_score: string | null; evidence_coverage: string; last_verified_at: string; generated_by: string;
    distribution_type: string; created_at: string; active_setup_effort: Guide["summary"]["activeSetupEffort"];
    approval_required: Guide["summary"]["approvalRequired"];
  }>(
    `select distinct on (a.id) a.slug as app_slug, a.name, a.category, a.logo_url, a.website_url, a.managed_oauth_status,
            a.oauth_supported, g.slug, g.difficulty_label, g.difficulty_score, g.evidence_coverage, g.last_verified_at,
            g.generated_by, g.distribution_type, g.created_at, g.active_setup_effort,
            g.guide_content_json->'summary'->>'approvalRequired' as approval_required
       from apps a join guides g on g.app_id=a.id and g.is_latest
      order by a.id, (g.context_key='public|') desc, g.created_at desc`,
  );
  return rows
    .map((r) => ({
      appSlug: r.app_slug,
      name: r.name,
      category: r.category,
      logoUrl: r.logo_url,
      websiteUrl: r.website_url,
      managedOAuth: r.managed_oauth_status,
      oauthSupported: r.oauth_supported,
      guideSlug: r.slug,
      difficultyLabel: r.difficulty_label,
      difficultyScore: r.difficulty_score === null ? null : Number(r.difficulty_score),
      activeEffort: r.active_setup_effort,
      approvalRequired: r.approval_required,
      evidenceCoverage: Number(r.evidence_coverage),
      lastVerifiedAt: new Date(r.last_verified_at).toISOString(),
      generatedBy: r.generated_by,
      distributionType: r.distribution_type,
      createdAt: new Date(r.created_at).toISOString(),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function recentGuides(limit = 6) {
  return withFallback(() => recentGuidesDb(limit), () => bundledRecentGuides(limit));
}

async function recentGuidesDb(limit: number) {
  return query<{ slug: string; name: string; generated_by: string; created_at: string; difficulty_label: string }>(
    `select g.slug, a.name, g.generated_by, g.created_at, g.difficulty_label from guides g join apps a on a.id=g.app_id
      order by g.created_at desc limit $1`,
    [limit],
  );
}
