import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { headers } from "next/headers";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  CircleDashed,
  ExternalLink,
  Hourglass,
  Info,
  Lock,
  UserRound,
  XCircle,
} from "lucide-react";
import { DifficultyBadge } from "@/components/difficulty-badge";
import { ProvenanceBadge } from "@/components/provenance-badge";
import { EvidenceLabel, SourceRefs } from "@/components/evidence-label";
import { GuideActions } from "@/components/guide-actions";
import { ScenarioSwitcher } from "@/components/scenario-switcher";
import { SetupChecklist } from "@/components/setup-checklist";
import { getGuideBySlug } from "@/lib/db/repo";
import { APPROVAL_LABEL, formatDate, formatRange, hostOf, safeHref } from "@/lib/format";
import { guideToMarkdown } from "@/lib/guide-markdown";
import { DIFFICULTY_DIMENSIONS, type Estimate, type Fact, type Guide } from "@/lib/schemas/guide";
import { cn } from "@/lib/utils";

async function load(slug: string) {
  await connection();
  try {
    return await getGuideBySlug(slug);
  } catch (e) {
    console.error(e);
    return null;
  }
}

export async function generateMetadata(props: PageProps<"/guides/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const found = await load(slug);
  if (!found) return { title: "Guide not found" };
  return { title: `${found.guide.app.name} OAuth guide`, description: found.guide.summary.verdict };
}

const TOC = [
  ["summary", "Decision summary"],
  ["path", "Integration path"],
  ["prerequisites", "Prerequisites"],
  ["steps", "Setup steps"],
  ["oauth", "OAuth configuration"],
  ["approval", "Approval & verification"],
  ["timeline", "Readiness timeline"],
  ["handoffs", "Agent vs human"],
  ["blockers", "Blockers"],
  ["evidence", "Evidence & sources"],
] as const;

function Section({ id, title, letter, children, intro }: { id: string; title: string; letter: string; children: React.ReactNode; intro?: string }) {
  return (
    <section id={id} className="scroll-mt-20 border-t pt-8">
      <h2 className="flex items-baseline gap-2 text-xl font-semibold tracking-tight">
        <span className="font-mono text-xs text-muted-foreground">{letter}</span>
        {title}
      </h2>
      {intro && <p className="mt-1 text-sm text-muted-foreground">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Metric({ label, est, highlight, icon: Icon }: { label: string; est: Estimate; highlight?: boolean; icon: typeof Hourglass }) {
  return (
    <div className={cn("rounded-xl border bg-card p-3", highlight && "border-primary/30 bg-primary/[0.03]")}>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="size-3.5" /> {label}
      </div>
      <div className="mt-1 text-lg font-semibold tracking-tight">{formatRange(est)}</div>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <EvidenceLabel status={est.evidenceStatus} />
        <SourceRefs ids={est.sourceIds} />
      </div>
      {est.note && <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{est.note}</p>}
      {est.assumptions.length > 0 && (
        <details className="mt-1.5 text-[11px] text-muted-foreground">
          <summary className="cursor-pointer select-none">Assumptions</summary>
          <ul className="mt-1 list-disc pl-4">{est.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

function FactRow({ label, fact }: { label: string; fact: Fact | null }) {
  return (
    <div className="grid gap-1 border-b py-2.5 text-sm last:border-0 sm:grid-cols-[180px_1fr]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>
        {fact ? (
          <span className="flex flex-wrap items-center gap-1.5">
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs break-all">{fact.value}</code>
            <EvidenceLabel status={fact.evidenceStatus} />
            <SourceRefs ids={fact.sourceIds} />
          </span>
        ) : (
          <span className="text-muted-foreground">Unknown — not confirmed by a retrieved source</span>
        )}
      </dd>
    </div>
  );
}

const GATE: Record<Guide["readinessTimeline"][number]["gate"], { label: string; className: string; icon: typeof CheckCircle2 }> = {
  immediate: { label: "Can do today", className: "text-emerald-700 bg-emerald-50 border-emerald-200", icon: CheckCircle2 },
  self_paced: { label: "Your pace", className: "text-blue-700 bg-blue-50 border-blue-200", icon: CircleDashed },
  external_approval: { label: "Waits on external approval", className: "text-amber-800 bg-amber-50 border-amber-200", icon: Hourglass },
  not_applicable: { label: "Not applicable", className: "text-zinc-500 bg-zinc-50 border-zinc-200", icon: XCircle },
};

async function GuideContent(props: PageProps<"/guides/[slug]">) {
  const { slug } = await props.params;
  const found = await load(slug);
  if (!found) notFound();
  const { guide: g, versions } = found;
  const c = g.computed;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost:3000"}`;
  const markdown = guideToMarkdown(g, `${origin}/guides/${found.slug}`);
  const oc = g.oauthConfiguration;
  const sourceById = new Map(g.sources.map((s) => [s.id, s]));
  const unsupported = g.app.oauthSupport === "unsupported";

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      {!found.isLatest && found.latestSlug && (
        <div className="no-print mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <Info className="size-4" /> You are viewing version {found.version}. A newer version exists:{" "}
          <Link className="font-medium underline" href={`/guides/${found.latestSlug}`}>open latest</Link>
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[200px_1fr] lg:gap-10">
        <aside className="no-print hidden lg:block">
          <nav className="sticky top-20 space-y-0.5 text-sm">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">On this page</p>
            {TOC.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="block rounded px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                {label}
              </a>
            ))}
            <div className="mt-4 rounded-lg border bg-card p-3 text-xs">
              <p className="font-medium">Next action</p>
              <p className="mt-1 text-muted-foreground [overflow-wrap:anywhere]">{g.summary.nextAction}</p>
            </div>
          </nav>
        </aside>

        <article className="min-w-0 space-y-8">
          {/* A. Quick decision summary */}
          <header id="summary" className="scroll-mt-20 space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs text-muted-foreground">
                  <Link href="/apps" className="hover:underline">Directory</Link> / {g.app.category}
                </p>
                <h1 className="mt-1 flex flex-wrap items-center gap-3 text-3xl font-semibold tracking-tight">
                  {g.app.name} OAuth guide
                  <DifficultyBadge label={c.difficultyLabel} score={c.difficultyScore} className="text-sm" />
                  <ProvenanceBadge generatedBy={g.generatedBy} />
                </h1>
                <p className="mt-2 max-w-2xl text-muted-foreground">{g.summary.verdict}</p>
              </div>
              <GuideActions slug={found.slug} markdown={markdown} appName={g.app.name} />
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>OAuth: <b className="text-foreground">{g.app.oauthSupport}</b></span>
              <span>Verified <b className="text-foreground">{formatDate(g.lastVerifiedAt)}</b></span>
              <span>Evidence coverage <b className="text-foreground">{c.evidenceCoverage}%</b></span>
              <span>Version <b className="text-foreground">v{found.version}</b></span>
              <span>Context: <b className="text-foreground">{g.context.distributionType}</b>{g.context.isDefaultContext && " (default)"}</span>
            </div>

            {g.generatedBy === "ai_pipeline" && (
              <div className="flex gap-2 rounded-lg border border-violet-200 bg-violet-50/60 p-3 text-sm text-violet-950">
                <Info className="mt-0.5 size-4 shrink-0" />
                <p>
                  Generated by the AI research pipeline from documents it retrieved on {formatDate(g.lastVerifiedAt)}. Every citation was checked
                  against those documents and unsupported claims were downgraded in code, but no human has reviewed this guide. Treat
                  anything labelled Unverified or Estimated as a lead, not a fact.
                  {found.runId && (
                    <>
                      {" "}
                      <Link className="font-medium underline" href={`/research/${found.runId}`}>See the full research log</Link>.
                    </>
                  )}
                </p>
              </div>
            )}

            {unsupported && (
              <div className="flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                <XCircle className="mt-0.5 size-4" /> Research found that {g.app.name} does not offer third-party OAuth. Alternatives are described below instead of a forced OAuth guide.
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Metric label="Active setup effort" est={g.summary.activeSetupEffort} icon={UserRound} />
              <Metric label="Time to first test connection" est={g.summary.timeToTestConnection} icon={CheckCircle2} highlight />
              <Metric label="External approval wait" est={g.summary.approvalWait} icon={Hourglass} />
              <Metric label="Time to production" est={g.summary.timeToProduction} icon={ArrowRight} />
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              <div className="rounded-xl border bg-card p-4 lg:col-span-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Why it&apos;s {c.difficultyLabel.toLowerCase()}</h3>
                  <span className="text-xs text-muted-foreground">
                    {c.difficultyComplete ? `${c.difficultyScore}/100` : `Incomplete — partial ${c.partialScore}/100`} ·{" "}
                    <Link href="/methodology#difficulty" className="hover:underline">rubric</Link>
                  </span>
                </div>
                <ul className="mt-3 space-y-2.5">
                  {DIFFICULTY_DIMENSIONS.map((d) => {
                    const b = g.summary.difficultyBreakdown.find((x) => x.dimension === d.key);
                    const score = b?.score ?? null;
                    return (
                      <li key={d.key} className="text-sm">
                        <div className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 text-xs text-muted-foreground sm:w-56 sm:flex-none">{d.label} <span className="opacity-60">({d.weight}%)</span></span>
                          <div className="flex gap-0.5" aria-label={`${score ?? "unknown"} of 5`}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <span key={n} className={cn("h-2 w-5 rounded-sm", score === null ? "bg-zinc-200 [background-image:repeating-linear-gradient(45deg,transparent,transparent_2px,rgba(0,0,0,.08)_2px,rgba(0,0,0,.08)_4px)]" : n <= score ? (score >= 4 ? "bg-red-500" : score >= 3 ? "bg-amber-500" : "bg-primary") : "bg-muted")} />
                            ))}
                          </div>
                          <span className="text-xs font-medium">{score === null ? "unknown" : `${score}/5`}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {b?.reason ?? "Not assessed."} <SourceRefs ids={b?.sourceIds ?? []} />
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div className="space-y-3">
                <div className="rounded-xl border bg-card p-4 text-sm">
                  <h3 className="font-semibold">{APPROVAL_LABEL[g.summary.approvalRequired]}</h3>
                  <p className="mt-1 text-muted-foreground">{g.summary.approvalSummary}</p>
                </div>
                <div className="rounded-xl border bg-card p-4 text-sm">
                  <h3 className="font-semibold">Potential costs</h3>
                  {g.summary.potentialCosts.length === 0 ? (
                    <p className="mt-1 text-muted-foreground">No costs identified in retrieved sources.</p>
                  ) : (
                    <ul className="mt-1 space-y-1.5">
                      {g.summary.potentialCosts.map((pc, i) => (
                        <li key={i} className="text-xs">
                          <span className="font-medium">{pc.item}:</span> <span className="text-muted-foreground">{pc.detail}</span> <EvidenceLabel status={pc.evidenceStatus} /> <SourceRefs ids={pc.sourceIds} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="rounded-xl border border-primary/30 bg-primary/[0.04] p-4 text-sm lg:hidden">
                  <h3 className="font-semibold">Next action</h3>
                  <p className="mt-1 [overflow-wrap:anywhere]">{g.summary.nextAction}</p>
                </div>
              </div>
            </div>
          </header>

          {/* B. Recommended integration path */}
          <Section id="path" letter="B" title="Recommended integration path">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-xl border bg-card p-4 text-sm">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold">Composio managed OAuth</h3>
                  <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", g.managedOAuth.availability === "available" ? "bg-emerald-50 text-emerald-800" : g.managedOAuth.availability === "unavailable" ? "bg-red-50 text-red-800" : "bg-zinc-100 text-zinc-700")}>
                    {g.managedOAuth.availability === "available" ? "Available (verified)" : g.managedOAuth.availability === "unavailable" ? "Not available" : "Unverified"}
                  </span>
                  <SourceRefs ids={g.managedOAuth.sourceIds} />
                </div>
                <p className="mt-2">{g.managedOAuth.recommendation}</p>
                <p className="mt-2 text-muted-foreground"><span className="font-medium text-foreground">When to bring your own OAuth app:</span> {g.managedOAuth.whenToUseCustom}</p>
              </div>
              <div className="space-y-2">
                {g.integrationPaths.map((p, i) => (
                  <div key={i} className={cn("rounded-xl border bg-card p-3 text-sm", p.recommended && "border-primary/40")}>
                    <div className="flex items-center gap-2">
                      <h3 className="font-medium">{p.name}</h3>
                      {p.recommended && <span className="rounded bg-primary px-1.5 py-0.5 text-[11px] font-medium text-primary-foreground">Recommended</span>}
                      <SourceRefs ids={p.sourceIds} />
                    </div>
                    <p className="mt-1 text-muted-foreground">{p.description}</p>
                    <p className="mt-1 text-xs"><span className="font-medium">Best for:</span> {p.bestFor}</p>
                  </div>
                ))}
              </div>
            </div>
            <h3 className="mb-2 mt-6 text-sm font-semibold">How requirements change with your use case</h3>
            <ScenarioSwitcher scenarios={g.scenarios} distribution={g.context.distributionType} />
            <div className="mt-3 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Guide context:</span> {g.context.useCase}
              {g.context.isDefaultContext && " — this is the disclosed default; search with a use case to generate a tailored guide."}
              {g.context.requestedScopes.length > 0 && <> · Permissions: {g.context.requestedScopes.join(", ")}</>}
              {g.context.assumptions.length > 0 && (
                <ul className="mt-1 list-disc pl-4">{g.context.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
              )}
            </div>
          </Section>

          {/* C. Prerequisites */}
          <Section id="prerequisites" letter="C" title="Prerequisites" intro="Conditional items only apply in the situation described — they are not universal requirements.">
            <ul className="divide-y rounded-xl border bg-card">
              {g.prerequisites.map((p, i) => (
                <li key={i} className="flex flex-col gap-1 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className={cn("mr-2 rounded px-1.5 py-0.5 text-[11px] font-medium", p.requirement === "required" ? "bg-foreground text-background" : p.requirement === "conditional" ? "bg-amber-50 text-amber-900" : "bg-muted text-muted-foreground")}>
                      {p.requirement}
                    </span>
                    {p.item}
                    {p.condition && <span className="text-muted-foreground"> — when {p.condition}</span>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <EvidenceLabel status={p.evidenceStatus} />
                    <SourceRefs ids={p.sourceIds} />
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          {/* D. Steps */}
          <Section id="steps" letter="D" title="Step-by-step setup" intro="Check steps off as you go — progress is saved in this browser. Steps tagged “Needed to test” get you to a first working connection.">
            <SetupChecklist steps={g.setupSteps} storageKey={`oauth-nav:${found.slug}`} />
          </Section>

          {/* E. OAuth config */}
          <Section id="oauth" letter="E" title="OAuth configuration" intro="Only values supported by a retrieved source are shown. Never paste real client secrets into this tool.">
            <dl className="rounded-xl border bg-card px-4">
              <FactRow label="Authorization endpoint" fact={oc.authorizationEndpoint} />
              <FactRow label="Token endpoint" fact={oc.tokenEndpoint} />
              <FactRow label="PKCE" fact={oc.pkce} />
              <FactRow label="Refresh tokens" fact={oc.refreshTokenSupport} />
              <FactRow label="Token expiry" fact={oc.tokenExpiry} />
            </dl>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="mb-2 text-sm font-semibold">Supported flows</h3>
                <ul className="space-y-1.5 text-sm">
                  {oc.supportedFlows.map((f, i) => <li key={i} className="flex flex-wrap items-center gap-1.5">{f.value} <EvidenceLabel status={f.evidenceStatus} /> <SourceRefs ids={f.sourceIds} /></li>)}
                </ul>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold">Redirect URI rules</h3>
                <ul className="space-y-1.5 text-sm">
                  {oc.redirectUriRules.map((f, i) => <li key={i} className="flex flex-wrap items-center gap-1.5">{f.value} <EvidenceLabel status={f.evidenceStatus} /> <SourceRefs ids={f.sourceIds} /></li>)}
                </ul>
              </div>
            </div>
            {oc.clientCredentialNotes.length > 0 && (
              <div className="mt-4 flex gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
                <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <ul className="space-y-1">{oc.clientCredentialNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>
              </div>
            )}
            <h3 className="mb-2 mt-6 text-sm font-semibold">Scopes &amp; permissions</h3>
            {oc.scopes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No scope strings listed — see notes above (some providers use capability toggles instead of scopes).</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                    <tr><th className="p-2.5">Scope</th><th className="p-2.5">Sensitivity</th><th className="p-2.5">What it allows / approval impact</th><th className="p-2.5">Evidence</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {oc.scopes.map((s, i) => (
                      <tr key={i} className="align-top">
                        <td className="p-2.5"><code className="font-mono text-xs break-all">{s.value}</code></td>
                        <td className="p-2.5">
                          <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", s.sensitivity === "restricted" ? "bg-red-50 text-red-800" : s.sensitivity === "sensitive" || s.sensitivity === "admin" ? "bg-amber-50 text-amber-900" : "bg-muted text-muted-foreground")}>{s.sensitivity}</span>
                        </td>
                        <td className="p-2.5 text-xs">{s.description}{s.approvalImpact && <span className="block text-muted-foreground">{s.approvalImpact}</span>}</td>
                        <td className="p-2.5"><span className="flex flex-wrap gap-1"><EvidenceLabel status={s.evidenceStatus} /><SourceRefs ids={s.sourceIds} /></span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          {/* F. Approval */}
          <Section id="approval" letter="F" title="Approval & verification" intro="Provider verification, marketplace review and workspace-admin approval are different gates with different owners.">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {g.approval.approvalTypes.map((a, i) => (
                <div key={i} className="print-break rounded-xl border bg-card p-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{a.type.replace(/_/g, " ")}</span>
                    <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", a.requirement === "required" ? "bg-red-50 text-red-800" : a.requirement === "conditional" ? "bg-amber-50 text-amber-900" : a.requirement === "not_required" ? "bg-emerald-50 text-emerald-800" : "bg-zinc-100 text-zinc-700")}>{a.requirement.replace("_", " ")}</span>
                  </div>
                  <h3 className="mt-2 font-medium">{a.name}</h3>
                  <p className="mt-1 text-muted-foreground">{a.description}</p>
                  <p className="mt-1 text-xs"><span className="font-medium">Triggered by:</span> {a.when}</p>
                  <div className="mt-2 flex items-center gap-1"><EvidenceLabel status={a.evidenceStatus} /><SourceRefs ids={a.sourceIds} /></div>
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border bg-card p-4 text-sm">
                <h3 className="font-semibold">Review timeline</h3>
                {g.approval.publishedTimeline ? (
                  <p className="mt-1">
                    <span className="font-medium">Published by provider:</span> {g.approval.publishedTimeline.value} <EvidenceLabel status={g.approval.publishedTimeline.evidenceStatus} /> <SourceRefs ids={g.approval.publishedTimeline.sourceIds} />
                  </p>
                ) : (
                  <p className="mt-1 font-medium">Provider has not published a reliable review timeline.</p>
                )}
                <p className="mt-2 text-muted-foreground">
                  <span className="font-medium text-foreground">Planning estimate:</span> {formatRange(g.approval.estimatedTimeline)} <EvidenceLabel status={g.approval.estimatedTimeline.evidenceStatus} />
                </p>
                {g.approval.estimatedTimeline.assumptions.length > 0 && (
                  <ul className="mt-1 list-disc pl-4 text-xs text-muted-foreground">{g.approval.estimatedTimeline.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
                )}
                {g.approval.reviewStages.length > 0 && (
                  <>
                    <h4 className="mt-3 text-xs font-semibold">Review stages</h4>
                    <ol className="mt-1 list-decimal pl-4 text-xs text-muted-foreground">{g.approval.reviewStages.map((s, i) => <li key={i}>{s}</li>)}</ol>
                  </>
                )}
              </div>
              <div className="space-y-3 text-sm">
                {g.approval.noReviewCases.length > 0 && (
                  <div className="rounded-xl border bg-card p-4">
                    <h3 className="font-semibold">Works without review</h3>
                    <ul className="mt-1 space-y-1">{g.approval.noReviewCases.map((f, i) => <li key={i} className="text-xs">{f.value} <EvidenceLabel status={f.evidenceStatus} /> <SourceRefs ids={f.sourceIds} /></li>)}</ul>
                  </div>
                )}
                {g.approval.submissionMaterials.length > 0 && (
                  <div className="rounded-xl border bg-card p-4">
                    <h3 className="font-semibold">Submission materials</h3>
                    <ul className="mt-1 space-y-1">{g.approval.submissionMaterials.map((f, i) => <li key={i} className="text-xs">{f.value} <EvidenceLabel status={f.evidenceStatus} /> <SourceRefs ids={f.sourceIds} /></li>)}</ul>
                  </div>
                )}
              </div>
            </div>
            {g.approval.rejectionRisks.length > 0 && (
              <div className="mt-4 rounded-xl border bg-card p-4 text-sm">
                <h3 className="font-semibold">Rejection risks &amp; how to prepare</h3>
                <ul className="mt-2 space-y-1.5">{g.approval.rejectionRisks.map((r, i) => <li key={i} className="text-xs"><span className="font-medium">{r.risk}</span> → {r.mitigation} <SourceRefs ids={r.sourceIds} /></li>)}</ul>
              </div>
            )}
          </Section>

          {/* G. Timeline */}
          <Section id="timeline" letter="G" title="OAuth readiness timeline" intro="Green milestones are within your control today; amber ones depend on someone else's review.">
            <ol className="relative space-y-3 border-l pl-6">
              {g.readinessTimeline.map((m, i) => {
                const gate = GATE[m.gate];
                return (
                  <li key={i} className="relative">
                    <span className={cn("absolute -left-[33px] top-0.5 flex size-5 items-center justify-center rounded-full border bg-background", gate.className)}>
                      <gate.icon className="size-3" />
                    </span>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{m.label}</span>
                      <span className={cn("rounded border px-1.5 py-0.5 text-[11px]", gate.className)}>{gate.label}</span>
                      <span className="text-xs text-muted-foreground">{m.estimate}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Section>

          {/* H. Handoffs */}
          <Section id="handoffs" letter="H" title="Agent vs human responsibilities" intro="“Agent did” lists only actions that were actually executed. Everything requiring an account, identity, legal acceptance or submission is yours.">
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr><th className="p-2.5">Task</th><th className="p-2.5">Agent can do</th><th className="p-2.5">Agent actually did</th><th className="p-2.5">Human?</th><th className="p-2.5">Next action</th></tr>
                </thead>
                <tbody className="divide-y">
                  {g.humanHandoffs.map((h2, i) => (
                    <tr key={i} className="align-top">
                      <td className="p-2.5 font-medium">{h2.task}</td>
                      <td className="p-2.5 text-xs text-muted-foreground">{h2.agentCanDo}</td>
                      <td className="p-2.5 text-xs"><span className="inline-flex items-start gap-1"><Bot className="mt-0.5 size-3 shrink-0 text-muted-foreground" />{h2.agentDid}</span></td>
                      <td className="p-2.5">{h2.humanNeeded ? <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-900"><UserRound className="size-3" />Yes</span> : <span className="text-xs text-muted-foreground">No</span>}</td>
                      <td className="p-2.5 text-xs">{h2.nextAction}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {/* I. Blockers */}
          <Section id="blockers" letter="I" title="Blocker resolution centre">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {g.blockers.map((b) => (
                <div key={b.id} className="print-break rounded-xl border bg-card p-4 text-sm">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", b.impact === "high" ? "text-red-600" : b.impact === "medium" ? "text-amber-600" : "text-zinc-500")} />
                    <div className="min-w-0">
                      <h3 className="font-medium">{b.title}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">{b.impact} impact · owner: {b.responsible} · {b.resolutionTested ? "resolution tested" : "resolution not tested"}</p>
                    </div>
                  </div>
                  <p className="mt-2">{b.description}</p>
                  <p className="mt-1 text-xs text-muted-foreground"><span className="font-medium text-foreground">When:</span> {b.whenItOccurs}</p>
                  <p className="mt-2 rounded-md bg-muted/60 p-2 text-xs"><span className="font-medium">How to resolve:</span> {b.resolution}</p>
                  <div className="mt-2 flex items-center gap-1"><EvidenceLabel status={b.evidenceStatus} /><SourceRefs ids={b.sourceIds} /></div>
                </div>
              ))}
            </div>
          </Section>

          {/* J. Evidence */}
          <Section id="evidence" letter="J" title="Evidence & sources">
            <div className="mb-4 flex flex-wrap gap-2 text-xs">
              {Object.entries(c.evidenceCounts).map(([k, n]) => (
                <span key={k} className="inline-flex items-center gap-1"><EvidenceLabel status={k as never} /> × {n}</span>
              ))}
              <span className="text-muted-foreground">→ {c.evidenceCoverage}% of material factual claims backed by official docs or tests (estimates excluded).</span>
            </div>

            <h3 className="mb-2 text-sm font-semibold">Investigation log</h3>
            <ul className="mb-6 space-y-2">
              {g.investigationResults.map((r, i) => (
                <li key={i} className="rounded-lg border bg-card p-3 text-sm [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", r.status === "success" ? "bg-emerald-50 text-emerald-800" : r.status === "blocked" ? "bg-red-50 text-red-800" : "bg-zinc-100 text-zinc-700")}>{r.status}</span>
                    <span className="font-medium">{r.action}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{r.method}</span>
                    <span className="text-[11px] text-muted-foreground">{r.timestamp.replace("T", " ").slice(0, 16)}</span>
                  </div>
                  {r.url && <p className="mt-1 font-mono text-[11px] break-all text-muted-foreground">{r.url}</p>}
                  <p className="mt-1 text-xs">{r.observation}</p>
                  {r.humanAction && <p className="mt-1 text-xs text-amber-900">→ Human: {r.humanAction}</p>}
                </li>
              ))}
            </ul>

            {g.corrections.length > 0 && (
              <>
                <h3 className="mb-2 text-sm font-semibold">Corrections made during research</h3>
                <ul className="mb-6 space-y-2">
                  {g.corrections.map((x, i) => (
                    <li key={i} className="rounded-lg border bg-card p-3 text-xs">
                      <p><span className="text-muted-foreground line-through">{x.original}</span> → <span className="font-medium">{x.corrected}</span> <SourceRefs ids={x.sourceIds} /></p>
                      <p className="mt-1 text-muted-foreground">{x.reason}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {g.uncertainties.length > 0 && (
              <>
                <h3 className="mb-2 text-sm font-semibold">Remaining uncertainties</h3>
                <ul className="mb-6 space-y-2">
                  {g.uncertainties.map((u, i) => (
                    <li key={i} className="rounded-lg border border-dashed p-3 text-xs">
                      <span className="font-medium">{u.topic}:</span> {u.detail} <span className="text-muted-foreground">→ {u.howToResolve}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <h3 className="mb-2 text-sm font-semibold">Sources ({g.sources.length})</h3>
            <ol className="space-y-2">
              {g.sources.map((s) => {
                const href = safeHref(s.url);
                return (
                  <li key={s.id} id={`source-${s.id}`} className="scroll-mt-20 rounded-lg border bg-card p-3 text-sm target:ring-2 target:ring-primary">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">{s.id}</span>
                      {href ? (
                        <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                          {s.title} <ExternalLink className="size-3" />
                        </a>
                      ) : (
                        <span className="font-medium">{s.title}</span>
                      )}
                      <span className={cn("rounded px-1.5 py-0.5 text-[11px]", s.sourceType === "secondary" ? "bg-violet-50 text-violet-800" : s.sourceType === "composio_docs" ? "bg-zinc-100 text-zinc-700" : "bg-blue-50 text-blue-800")}>{s.sourceType.replace(/_/g, " ")}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{hostOf(s.url)} · accessed {formatDate(s.accessedAt)}</p>
                    <blockquote className="mt-1.5 border-l-2 pl-2 text-xs italic">{s.excerpt}</blockquote>
                  </li>
                );
              })}
            </ol>
            {sourceById.size === 0 && <p className="text-sm text-muted-foreground">No verified sources.</p>}

            {versions.length > 1 && (
              <div className="no-print mt-6 text-xs text-muted-foreground">
                Versions:{" "}
                {versions.map((v, i) => (
                  <span key={v.slug}>
                    {i > 0 && " · "}
                    <Link href={`/guides/${v.slug}`} className={cn("hover:underline", v.slug === found.slug && "font-semibold text-foreground")}>v{v.version} ({formatDate(v.created_at)})</Link>
                  </span>
                ))}
              </div>
            )}
          </Section>
        </article>
      </div>
    </div>
  );
}

export default function GuidePage(props: PageProps<"/guides/[slug]">) {
  return (
    <Suspense fallback={<PageSkeleton label="Loading guide" />}>
      <GuideContent {...props} />
    </Suspense>
  );
}
