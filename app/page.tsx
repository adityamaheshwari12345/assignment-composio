import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import Link from "next/link";
import { ArrowRight, BookOpenCheck, Bot, Clock, FileSearch, UserRound } from "lucide-react";
import { AppCard } from "@/components/app-card";
import { SearchBar } from "@/components/search-bar";
import { EvidenceLabel } from "@/components/evidence-label";
import { DifficultyBadge } from "@/components/difficulty-badge";
import { loadDirectory, loadRecent } from "@/lib/data";
import { EVIDENCE_META, formatDate } from "@/lib/format";
import type { EvidenceStatus } from "@/lib/schemas/guide";

async function HomeContent() {
  const [{ apps, error, offline }, recent] = await Promise.all([loadDirectory(), loadRecent()]);
  const featured = [...apps].sort((a, b) => (a.generatedBy === b.generatedBy ? a.name.localeCompare(b.name) : a.generatedBy === "manual_research" ? -1 : 1)).slice(0, 4);

  return (
    <div className="mx-auto max-w-6xl px-4">
      <section className="mx-auto flex max-w-3xl flex-col items-center gap-5 py-14 text-center sm:py-20">
        <span className="rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground">For developers shipping AI agents that act on users&apos; accounts</span>
        <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">Know your OAuth requirements before you start building.</h1>
        <p className="max-w-2xl text-balance text-muted-foreground">
          See setup effort, approval wait and blockers — separately — with every requirement traced to official documentation.
          For apps we haven&apos;t covered, an AI research agent investigates live and publishes a shareable guide.
        </p>
        <div className="w-full">
          <SearchBar apps={apps.map((a) => ({ appSlug: a.appSlug, name: a.name, websiteUrl: a.websiteUrl }))} autoFocus />
        </div>
        <div className="flex flex-wrap justify-center gap-2 text-xs text-muted-foreground">
          Filter:
          {["Easy", "Moderate", "Hard", "Very hard"].map((d) => (
            <Link key={d} href={`/apps?difficulty=${encodeURIComponent(d)}`}>
              <DifficultyBadge label={d} />
            </Link>
          ))}
        </div>
      </section>

      {offline && (
        <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Offline mode: showing the {apps.length} bundled guides. New research and refreshes need the database and are unavailable.
        </p>
      )}
      {error && <p className="mb-6 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <section className="pb-12">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="text-lg font-semibold">Researched guides</h2>
            <p className="text-sm text-muted-foreground">Four deliberately varied providers, from self-serve to security-assessment territory.</p>
          </div>
          <Link href="/apps" className="flex items-center gap-1 text-sm text-primary hover:underline">
            Full directory <ArrowRight className="size-3.5" />
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {featured.map((a) => (
            <AppCard key={a.appSlug} app={a} />
          ))}
        </div>
      </section>

      <section className="grid gap-4 pb-12 md:grid-cols-3">
        {[
          { icon: Clock, title: "Test-ready vs production-ready", body: "Hands-on effort, time to first test connection and external approval wait are separate numbers — you can often start building today." },
          { icon: FileSearch, title: "Evidence on every claim", body: "Each requirement carries its own evidence label and links to the exact official page it came from." },
          { icon: UserRound, title: "Clear human handoffs", body: "The agent researches and probes public portals. Sign-ins, verification, legal terms and submissions are flagged as yours." },
        ].map((f) => (
          <div key={f.title} className="rounded-xl border bg-card p-5">
            <f.icon className="mb-3 size-5 text-primary" />
            <h3 className="mb-1 font-medium">{f.title}</h3>
            <p className="text-sm text-muted-foreground">{f.body}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-6 pb-16 lg:grid-cols-5">
        <div className="rounded-xl border bg-card p-5 lg:col-span-3">
          <div className="mb-3 flex items-center gap-2">
            <BookOpenCheck className="size-4 text-primary" />
            <h2 className="font-semibold">How to read evidence labels</h2>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(EVIDENCE_META) as EvidenceStatus[]).map((k) => (
              <li key={k} className="flex items-start gap-2 text-sm">
                <EvidenceLabel status={k} className="mt-0.5" />
                <span className="text-muted-foreground">{EVIDENCE_META[k].description}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">
            Evidence coverage = share of material factual claims backed by official docs or actual tests. It is not a probability that the guide is correct.{" "}
            <Link href="/methodology" className="text-primary hover:underline">Read the methodology →</Link>
          </p>
        </div>
        <div className="rounded-xl border bg-card p-5 lg:col-span-2">
          <div className="mb-3 flex items-center gap-2">
            <Bot className="size-4 text-primary" />
            <h2 className="font-semibold">Recently generated</h2>
          </div>
          {recent.guides.length === 0 && recent.runs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No guides yet.</p>
          ) : (
            <ul className="divide-y text-sm">
              {recent.guides.map((g) => (
                <li key={g.slug} className="flex items-center justify-between py-2">
                  <Link href={`/guides/${g.slug}`} className="font-medium hover:text-primary">{g.name}</Link>
                  <span className="text-xs text-muted-foreground">
                    {g.generated_by === "ai_pipeline" ? "AI research" : "Manual research"} · {formatDate(g.created_at)}
                  </span>
                </li>
              ))}
              {recent.runs
                .filter((r) => !r.slug)
                .map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2">
                    <Link href={`/research/${r.id}`} className="hover:text-primary">Research: {r.query}</Link>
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
