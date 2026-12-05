import { Suspense } from "react";
import Link from "next/link";
import { PageSkeleton } from "@/components/page-skeleton";
import { AppTable } from "@/components/app-card";
import { SearchBar } from "@/components/search-bar";
import { EvidenceLabel } from "@/components/evidence-label";
import { Notice } from "@/components/notice";
import { loadDirectory, loadRecent } from "@/lib/data";
import { EVIDENCE_META, formatDate } from "@/lib/format";
import type { EvidenceStatus } from "@/lib/schemas/guide";

const PRINCIPLES = [
  ["Test-ready is not production-ready", "Hands-on effort, time to a first test connection and the external approval wait are separate numbers. You can often start today."],
  ["Every claim carries evidence", "Each requirement has its own label and links to the official page it came from. Gaps are shown as gaps."],
  ["Human steps are marked as yours", "The agent reads docs and probes public pages. Sign-ins, verification, legal terms and submissions stay with you."],
] as const;

async function HomeContent() {
  const [{ apps, error, offline }, recent] = await Promise.all([loadDirectory(), loadRecent()]);
  const ordered = [...apps].sort((a, b) => (a.generatedBy === b.generatedBy ? a.name.localeCompare(b.name) : a.generatedBy === "manual_research" ? -1 : 1));

  return (
    <div className="mx-auto max-w-6xl px-5">
      <section className="grid gap-10 pb-16 pt-16 sm:pt-24 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <p className="eyebrow rise">OAuth requirements for AI agents</p>
          <h1 className="rise rise-2 mt-5 text-[2.75rem] leading-[1.05] sm:text-6xl">
            Know what an integration takes <em className="text-muted-foreground">before</em> you build it.
          </h1>
          <p className="rise rise-3 mt-6 max-w-xl text-[17px] leading-relaxed text-muted-foreground">
            Setup effort, approval wait and blockers for any app, each traced to official documentation. Apps not yet covered are researched live and published at a permanent link.
          </p>
        </div>
        <div className="rise rise-3 lg:col-span-12">
          <SearchBar apps={apps.map((a) => ({ appSlug: a.appSlug, name: a.name, websiteUrl: a.websiteUrl }))} autoFocus />
        </div>
      </section>

      {offline && <Notice className="mb-10">Offline: showing the {apps.length} bundled guides. New research and refreshes need the database.</Notice>}
      {error && <Notice tone="bad" className="mb-10">{error}</Notice>}

      <section className="pb-20">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-2xl">Guides</h2>
          <Link href="/apps" className="link text-sm text-muted-foreground">Filter and sort</Link>
        </div>
        <AppTable apps={ordered} />
      </section>

      <section className="grid gap-10 border-t border-rule py-12 md:grid-cols-3">
        {PRINCIPLES.map(([title, body], i) => (
          <div key={title}>
            <p className="tnum font-mono text-xs text-muted-foreground">0{i + 1}</p>
            <h3 className="mt-3 font-serif text-xl leading-snug">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-12 border-t py-12 pb-20 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h2 className="text-2xl">Reading evidence labels</h2>
          <dl className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-[8.5rem_1fr]">
            {(Object.keys(EVIDENCE_META) as EvidenceStatus[]).map((k) => (
              <div key={k} className="contents">
                <dt className="pt-0.5"><EvidenceLabel status={k} /></dt>
                <dd className="text-sm text-muted-foreground">{EVIDENCE_META[k].description}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6 max-w-xl text-xs leading-relaxed text-muted-foreground">
            Evidence coverage is the share of material claims backed by official docs or tests. It is not a probability that a guide is correct.{" "}
            <Link href="/methodology" className="link text-foreground">Methodology</Link>
          </p>
        </div>
        <div className="lg:col-span-5">
          <h2 className="text-2xl">Recently published</h2>
          {recent.guides.length === 0 && recent.runs.length === 0 ? (
            <p className="mt-6 text-sm text-muted-foreground">Nothing yet.</p>
          ) : (
            <ul className="mt-6 border-t text-sm">
              {recent.guides.map((g) => (
                <li key={g.slug} className="flex items-baseline justify-between gap-4 border-b py-2.5">
                  <Link href={`/guides/${g.slug}`} className="hover:text-accent">
                    {g.name} <span className="font-mono text-xs text-muted-foreground">{g.slug.match(/-v(\d+)$/)?.[0].slice(1)}</span>
                  </Link>
                  <span className="tnum shrink-0 text-xs text-muted-foreground">
                    {g.generated_by === "ai_pipeline" ? "AI" : "Manual"} · {formatDate(g.created_at)}
                  </span>
                </li>
              ))}
              {recent.runs
                .filter((r) => !r.slug)
                .map((r) => (
                  <li key={r.id} className="flex items-baseline justify-between gap-4 border-b py-2.5">
                    <Link href={`/research/${r.id}`} className="hover:text-accent">Research: {r.query}</Link>
                    <span className="text-xs text-muted-foreground">{r.status}</span>
                  </li>
                ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}
