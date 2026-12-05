import { createHash } from "node:crypto";
import { GuideArchiveSchema } from "@/lib/db/archive";
import { GuideDraftSchema, type Guide } from "@/lib/schemas/guide";
import { finalizeGuide } from "@/lib/scoring";
import type { EventRow, RunRow } from "@/lib/db/runs";
import type { AppListItem } from "@/lib/db/repo";
// The same files `npm run db:seed` loads. Imported statically so they ship inside the server bundle.
import github from "@/data/seed-guides/github.json";
import gmail from "@/data/seed-guides/gmail.json";
import notion from "@/data/seed-guides/notion.json";
import slack from "@/data/seed-guides/slack.json";
import asanaArchive from "@/data/generated-guides/asana.json";
import linearArchive from "@/data/generated-guides/linear.json";

/**
 * Read-only, in-memory copy of the published guides, used when the database is not configured or unreachable
 * ("offline mode"). Slugs, versions and research logs are identical to what the seed script writes, so shared
 * links resolve the same way with or without a database.
 */

type Version = {
  slug: string;
  version: number;
  status: string;
  isLatest: boolean;
  createdAt: string;
  appSlug: string;
  contextKey: string;
  guide: Guide;
  runId: string | null;
};

// Must match lib/db/repo.ts (kept local to avoid importing the pg pool into this module).
function contextKey(distribution: string, scopes: string[]) {
  const s = [...new Set(scopes.map((x) => x.trim().toLowerCase()).filter(Boolean))].sort();
  return `${distribution}|${s.join(",")}`;
}
function slugify(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "app";
}
const utc = (d: string) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00Z` : d).toISOString();

type Store = { versions: Version[]; runs: Map<string, RunRow>; events: Map<string, EventRow[]> };
let store: Store | null = null;

function build(): Store {
  const versions: Version[] = [];
  const runs = new Map<string, RunRow>();
  const events = new Map<string, EventRow[]>();

  for (const raw of [github, gmail, notion, slack]) {
    const guide = finalizeGuide(GuideDraftSchema.parse(raw));
    const appSlug = slugify(guide.app.slug || guide.app.name);
    const key = contextKey(guide.context.distributionType, guide.context.requestedScopes);
    const suffix = key === "public|" ? "" : `-${createHash("sha1").update(key).digest("hex").slice(0, 6)}`;
    versions.push({
      slug: `${appSlug}${suffix}-v1`, version: 1, status: guide.computed.difficultyComplete ? "published" : "partial", isLatest: true,
      createdAt: utc(guide.lastVerifiedAt), appSlug, contextKey: key, guide, runId: null,
    });
  }

  for (const raw of [asanaArchive, linearArchive]) {
    const a = GuideArchiveSchema.parse(raw);
    for (const v of a.versions) {
      const g = v.guide;
      versions.push({
        slug: v.slug, version: v.version, status: v.status, isLatest: v.isLatest, createdAt: v.createdAt, appSlug: a.appSlug,
        contextKey: contextKey(g.context.distributionType, g.context.requestedScopes), guide: g, runId: v.run?.id ?? null,
      });
      if (v.run) {
        const r = v.run;
        runs.set(r.id, {
          id: r.id, query: r.query, status: r.status as RunRow["status"], current_stage: "done" as RunRow["current_stage"],
          state: { ...(r.state as unknown as RunRow["state"]), registry: r.state.registry.map((e) => ({ ...e, text: null })) },
          error_message: null, refresh_of_slug: r.refreshOfSlug, locked_until: null, started_at: r.startedAt, completed_at: r.completedAt,
        });
        events.set(r.id, r.events.map((e, i) => ({
          id: String(i + 1), stage: e.stage, action: e.action, status: e.status, source_url: e.sourceUrl,
          observation: e.observation, human_action: e.humanAction, created_at: e.createdAt,
        })));
      }
    }
  }
  return { versions, runs, events };
}

const s = () => (store ??= build());

export function bundledGetGuideBySlug(slug: string) {
  const all = s().versions;
  const row =
    all.find((v) => v.slug === slug) ??
    all.filter((v) => v.appSlug === slug && v.isLatest).sort((a, b) => Number(b.contextKey === "public|") - Number(a.contextKey === "public|"))[0];
  if (!row) return null;
  const sameContext = all.filter((v) => v.appSlug === row.appSlug && v.contextKey === row.contextKey);
  const latest = row.isLatest ? null : (sameContext.find((v) => v.isLatest)?.slug ?? null);
  return {
    guide: row.guide, slug: row.slug, version: row.version, status: row.status, isLatest: row.isLatest, latestSlug: latest, appSlug: row.appSlug,
    versions: sameContext
      .sort((a, b) => b.version - a.version)
      .map((v) => ({ slug: v.slug, version: v.version, created_at: v.createdAt, generated_by: v.guide.generatedBy })),
    runId: row.runId,
  };
}

export function bundledFindExistingGuide(appSlug: string, distribution: string, scopes: string[]) {
  const key = contextKey(distribution, scopes);
  const rows = s().versions.filter(
    (v) => v.appSlug === appSlug && v.isLatest && v.guide.context.distributionType === distribution && (scopes.length === 0 || v.contextKey === key),
  );
  return rows.sort((a, b) => Number(b.contextKey === key) - Number(a.contextKey === key))[0]?.slug ?? null;
}

export function bundledListApps(): AppListItem[] {
  const byApp = new Map<string, Version>();
  for (const v of s().versions.filter((x) => x.isLatest)) {
    const cur = byApp.get(v.appSlug);
    if (!cur || (v.contextKey === "public|" && cur.contextKey !== "public|")) byApp.set(v.appSlug, v);
  }
  return [...byApp.values()]
    .map((v) => {
      const g = v.guide;
      return {
        appSlug: v.appSlug, name: g.app.name, category: g.app.category, logoUrl: null, websiteUrl: g.app.website,
        managedOAuth: g.managedOAuth.availability, oauthSupported: g.app.oauthSupport, guideSlug: v.slug,
        difficultyLabel: g.computed.difficultyLabel, difficultyScore: g.computed.difficultyScore, activeEffort: g.summary.activeSetupEffort,
        approvalRequired: g.summary.approvalRequired, evidenceCoverage: g.computed.evidenceCoverage, lastVerifiedAt: utc(g.lastVerifiedAt),
        generatedBy: g.generatedBy, distributionType: g.context.distributionType, createdAt: v.createdAt,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function bundledRecentGuides(limit = 6) {
  return [...s().versions]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map((v) => ({ slug: v.slug, name: v.guide.app.name, generated_by: v.guide.generatedBy, created_at: v.createdAt, difficulty_label: v.guide.computed.difficultyLabel }));
}

export function bundledGetRun(id: string): RunRow | null {
  return s().runs.get(id) ?? null;
}

export function bundledGetEvents(runId: string, afterId = 0): EventRow[] {
  return (s().events.get(runId) ?? []).filter((e) => Number(e.id) > afterId);
}

export function bundledRecentRuns(limit = 8) {
  const slugByRun = new Map(s().versions.filter((v) => v.runId).map((v) => [v.runId!, v.slug]));
  return [...s().runs.values()]
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
    .slice(0, limit)
    .map((r) => ({ id: r.id, query: r.query, status: r.status, started_at: r.started_at, slug: slugByRun.get(r.id) ?? null }));
}
