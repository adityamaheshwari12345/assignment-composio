import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { headers } from "next/headers";
import { DifficultyBadge } from "@/components/difficulty-badge";
import { ProvenanceBadge } from "@/components/provenance-badge";
import { EvidenceLabel, SourceRefs } from "@/components/evidence-label";
import { GuideActions } from "@/components/guide-actions";
import { Notice } from "@/components/notice";
import { ScenarioSwitcher } from "@/components/scenario-switcher";
import { SetupChecklist } from "@/components/setup-checklist";
import { Tag, type Tone } from "@/components/tag";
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
  ["summary", "Summary"],
  ["path", "Integration path"],
  ["prerequisites", "Prerequisites"],
  ["steps", "Setup steps"],
  ["oauth", "OAuth configuration"],
  ["approval", "Approval"],
  ["timeline", "Readiness timeline"],
  ["handoffs", "Agent and human"],
  ["blockers", "Blockers"],
  ["evidence", "Evidence and sources"],
] as const;

function Section({ id, n, title, children, intro }: { id: string; n: number; title: string; children: React.ReactNode; intro?: string }) {
  return (
    <section id={id} className="scroll-mt-8 border-t border-rule pt-6">
      <div className="flex items-baseline gap-4">
        <span className="tnum font-mono text-xs text-muted-foreground">{String(n).padStart(2, "0")}</span>
        <h2 className="text-[28px] leading-tight">{title}</h2>
      </div>
      {intro && <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{intro}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Sub({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn("eyebrow mb-3", className)}>{children}</h3>;
}

/** Evidence label plus source refs, the trailing marks on any claim. */
function Ev({ status, ids }: { status: Fact["evidenceStatus"]; ids: string[] }) {
  return (
    <span className="ml-1.5 inline-flex flex-wrap items-baseline gap-1.5 align-baseline">
      <EvidenceLabel status={status} />
      <SourceRefs ids={ids} />
    </span>
  );
}

function Metric({ label, est }: { label: string; est: Estimate }) {
  return (
    <div className="border-t py-4 sm:border-t-0 sm:border-l sm:px-5 sm:first:border-l-0 sm:first:pl-0">
      <div className="text-[13px] text-muted-foreground">{label}</div>
      <div className="tnum mt-2 font-serif text-[26px] leading-tight">{formatRange(est)}</div>
      <div className="mt-2 flex flex-wrap items-baseline gap-1.5">
        <EvidenceLabel status={est.evidenceStatus} />
        <SourceRefs ids={est.sourceIds} />
      </div>
      {est.note && <p className="mt-2 text-xs leading-snug text-muted-foreground">{est.note}</p>}
      {est.assumptions.length > 0 && (
        <details className="mt-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none hover:text-foreground">Assumptions</summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">{est.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

function FactRow({ label, fact }: { label: string; fact: Fact | null }) {
  return (
    <div className="grid gap-1 border-b py-3 text-sm sm:grid-cols-[13rem_1fr]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>
        {fact ? (
          <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <code className="font-mono text-[13px] break-all">{fact.value}</code>
            <EvidenceLabel status={fact.evidenceStatus} />
            <SourceRefs ids={fact.sourceIds} />
          </span>
        ) : (
          <span className="text-muted-foreground">Unknown. Not confirmed by a retrieved source.</span>
        )}
      </dd>
    </div>
  );
}

const GATE: Record<Guide["readinessTimeline"][number]["gate"], { label: string; tone: Tone }> = {
  immediate: { label: "Can do today", tone: "ok" },
  self_paced: { label: "Your pace", tone: "ink" },
  external_approval: { label: "Waits on approval", tone: "warn" },
  not_applicable: { label: "Not applicable", tone: "muted" },
};
const REQ_TONE: Record<string, Tone> = { required: "bad", conditional: "warn", not_required: "ok", optional: "muted", unknown: "muted" };
const SENS_TONE: Record<string, Tone> = { restricted: "bad", sensitive: "warn", admin: "warn" };
const IMPACT_TONE: Record<string, Tone> = { high: "bad", medium: "warn", low: "muted" };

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
    <div className="mx-auto max-w-6xl px-5 py-10">
      {!found.isLatest && found.latestSlug && (
        <Notice className="no-print mb-8">
          You are viewing version {found.version}. A newer version exists:{" "}
          <Link className="link font-medium" href={`/guides/${found.latestSlug}`}>open latest</Link>
        </Notice>
      )}

      <div className="lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-14">
        <aside className="no-print hidden lg:block">
          <nav className="sticky top-8 text-[13px]">
            <p className="eyebrow mb-3">Contents</p>
            <ol className="space-y-1.5">
              {TOC.map(([id, label], i) => (
                <li key={id}>
                  <a href={`#${id}`} className="flex gap-2.5 text-muted-foreground hover:text-foreground">
                    <span className="tnum font-mono text-[11px] leading-5 opacity-60">{String(i).padStart(2, "0")}</span>
                    {label}
                  </a>
                </li>
              ))}
            </ol>
            <div className="mt-8 border-t border-rule pt-3">
              <p className="eyebrow">Next action</p>
              <p className="mt-2 leading-snug [overflow-wrap:anywhere]">{g.summary.nextAction}</p>
            </div>
          </nav>
        </aside>

        <article className="min-w-0 space-y-16">
          <header id="summary" className="scroll-mt-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-baseline sm:justify-between">
              <p className="eyebrow">
                <Link href="/apps" className="hover:text-foreground">Directory</Link> / {g.app.category}
              </p>
              <GuideActions slug={found.slug} markdown={markdown} appName={g.app.name} />
            </div>
            <h1 className="mt-5 text-5xl leading-[1.02] sm:text-6xl">
              {g.app.name} <span className="sr-only">OAuth guide</span>
            </h1>
            <div className="mt-5 flex flex-wrap items-baseline gap-x-6 gap-y-2">
              <DifficultyBadge label={c.difficultyLabel} score={c.difficultyScore} className="text-[15px]" />
              <ProvenanceBadge generatedBy={g.generatedBy} />
              <span className="tnum font-mono text-[11px] text-muted-foreground">
                v{found.version} · verified {formatDate(g.lastVerifiedAt)} · {c.evidenceCoverage}% evidence · {g.context.distributionType}
                {g.context.isDefaultContext && " (default)"} · OAuth {g.app.oauthSupport}
              </span>
            </div>
            <p className="mt-6 max-w-3xl font-serif text-lg leading-snug sm:text-[21px]">{g.summary.verdict}</p>

            {g.generatedBy === "ai_pipeline" && (
              <Notice tone="accent" className="mt-6 max-w-3xl">
                Generated by the research agent from documents it retrieved on {formatDate(g.lastVerifiedAt)}. Citations were checked against those
                documents and unsupported claims were downgraded in code, but no human has reviewed it. Treat Unverified and Estimated items as leads.
                {found.runId && (
                  <>
                    {" "}
                    <Link className="link" href={`/research/${found.runId}`}>Research log</Link>
                  </>
                )}
              </Notice>
            )}
            {unsupported && (
              <Notice tone="bad" className="mt-6 max-w-3xl">
                Research found that {g.app.name} does not offer third-party OAuth. Alternatives are described below instead.
              </Notice>
            )}

            <div className="mt-10 grid grid-cols-1 border-y border-rule sm:grid-cols-2 lg:grid-cols-4">
              <Metric label="Active setup effort" est={g.summary.activeSetupEffort} />
              <Metric label="Time to first test connection" est={g.summary.timeToTestConnection} />
              <Metric label="External approval wait" est={g.summary.approvalWait} />
              <Metric label="Time to production" est={g.summary.timeToProduction} />
            </div>

            <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_17rem]">
              <div>
                <div className="flex items-baseline justify-between">
                  <Sub className="mb-0">Why it&apos;s {c.difficultyLabel.toLowerCase()}</Sub>
                  <span className="tnum font-mono text-[11px] text-muted-foreground">
                    {c.difficultyComplete ? `${c.difficultyScore}/100` : `incomplete, partial ${c.partialScore}/100`} ·{" "}
                    <Link href="/methodology#difficulty" className="link">rubric</Link>
                  </span>
                </div>
                <ul className="mt-3 border-t">
                  {DIFFICULTY_DIMENSIONS.map((d) => {
                    const b = g.summary.difficultyBreakdown.find((x) => x.dimension === d.key);
                    const score = b?.score ?? null;
                    return (
                      <li key={d.key} className="grid gap-x-6 gap-y-1 border-b py-3 sm:grid-cols-[14rem_1fr]">
                        <div className="flex items-center justify-between gap-3 sm:block">
                          <p className="text-sm">{d.label} <span className="tnum font-mono text-[11px] text-muted-foreground">{d.weight}%</span></p>
                          <div className="mt-1.5 flex items-center gap-2" aria-label={`${score ?? "unknown"} of 5`}>
                            <span className="flex gap-[3px]">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <span key={n} className={cn("h-[7px] w-4", score === null ? "border border-dashed border-input" : n <= score ? (score >= 4 ? "bg-bad" : score >= 3 ? "bg-warn" : "bg-foreground") : "bg-border")} />
                              ))}
                            </span>
                            <span className="tnum font-mono text-[11px] text-muted-foreground">{score === null ? "unknown" : `${score}/5`}</span>
                          </div>
                        </div>
                        <p className="text-sm leading-relaxed text-muted-foreground">
                          {b?.reason ?? "Not assessed."} <SourceRefs ids={b?.sourceIds ?? []} />
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div className="space-y-8 text-sm">
                <div>
                  <Sub>Approval</Sub>
                  <p className="font-medium">{APPROVAL_LABEL[g.summary.approvalRequired]}</p>
                  <p className="mt-1 leading-relaxed text-muted-foreground">{g.summary.approvalSummary}</p>
                </div>
                <div>
                  <Sub>Potential costs</Sub>
                  {g.summary.potentialCosts.length === 0 ? (
                    <p className="text-muted-foreground">None identified in retrieved sources.</p>
                  ) : (
                    <ul className="space-y-2">
                      {g.summary.potentialCosts.map((pc, i) => (
                        <li key={i} className="leading-relaxed">
                          <span className="font-medium">{pc.item}.</span> <span className="text-muted-foreground">{pc.detail}</span>
                          <Ev status={pc.evidenceStatus} ids={pc.sourceIds} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="border-t border-rule pt-3 lg:hidden">
                  <Sub>Next action</Sub>
                  <p className="[overflow-wrap:anywhere]">{g.summary.nextAction}</p>
                </div>
              </div>
            </div>
          </header>

          <Section id="path" n={1} title="Integration path">
            <div className="grid gap-10 md:grid-cols-2">
              <div className="text-sm leading-relaxed">
                <div className="flex flex-wrap items-baseline gap-3">
                  <h3 className="text-base font-medium">Composio managed OAuth</h3>
                  <Tag tone={g.managedOAuth.availability === "available" ? "ok" : g.managedOAuth.availability === "unavailable" ? "bad" : "muted"}>
                    {g.managedOAuth.availability === "available" ? "Available, verified" : g.managedOAuth.availability === "unavailable" ? "Not available" : "Unverified"}
                  </Tag>
                  <SourceRefs ids={g.managedOAuth.sourceIds} />
                </div>
                <p className="mt-2">{g.managedOAuth.recommendation}</p>
                <p className="mt-3 text-muted-foreground"><span className="text-foreground">When to bring your own OAuth app:</span> {g.managedOAuth.whenToUseCustom}</p>
              </div>
              <ul className="border-t text-sm">
                {g.integrationPaths.map((p, i) => (
                  <li key={i} className="border-b py-3">
                    <div className="flex flex-wrap items-baseline gap-3">
                      <h3 className="font-medium">{p.name}</h3>
                      {p.recommended && <Tag tone="ink">Recommended</Tag>}
                      <SourceRefs ids={p.sourceIds} />
                    </div>
                    <p className="mt-1 leading-relaxed text-muted-foreground">{p.description}</p>
                    <p className="mt-1 text-xs"><span className="text-muted-foreground">Best for:</span> {p.bestFor}</p>
                  </li>
                ))}
              </ul>
            </div>
            <Sub className="mt-12">How requirements change with your use case</Sub>
            <ScenarioSwitcher scenarios={g.scenarios} distribution={g.context.distributionType} />
            <p className="mt-6 max-w-3xl text-xs leading-relaxed text-muted-foreground">
              <span className="text-foreground">Guide context:</span> {g.context.useCase}
              {g.context.isDefaultContext && ". This is the disclosed default; search with a use case for a tailored guide."}
              {g.context.requestedScopes.length > 0 && <> Permissions: {g.context.requestedScopes.join(", ")}.</>}
            </p>
            {g.context.assumptions.length > 0 && (
              <ul className="mt-1 max-w-3xl list-disc pl-4 text-xs text-muted-foreground">{g.context.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
            )}
          </Section>

          <Section id="prerequisites" n={2} title="Prerequisites" intro="Conditional items apply only in the situation described.">
            <ul className="border-t">
              {g.prerequisites.map((p, i) => (
                <li key={i} className="grid gap-x-6 gap-y-1 border-b py-3 text-sm sm:grid-cols-[7rem_1fr_auto]">
                  <Tag tone={p.requirement === "required" ? "ink" : p.requirement === "conditional" ? "warn" : "muted"} className="self-start pt-1">{p.requirement}</Tag>
                  <p className="leading-relaxed">
                    {p.item}
                    {p.condition && <span className="text-muted-foreground">, when {p.condition}</span>}
                  </p>
                  <span className="flex items-baseline gap-1.5">
                    <EvidenceLabel status={p.evidenceStatus} />
                    <SourceRefs ids={p.sourceIds} />
                  </span>
                </li>
              ))}
            </ul>
          </Section>

          <Section id="steps" n={3} title="Setup steps" intro="Progress is saved in this browser. Steps marked “Needed to test” get you to a first working connection.">
            <SetupChecklist steps={g.setupSteps} storageKey={`oauth-nav:${found.slug}`} />
          </Section>

          <Section id="oauth" n={4} title="OAuth configuration" intro="Only values supported by a retrieved source are shown. Never paste real client secrets into this tool.">
            <dl className="border-t">
              <FactRow label="Authorization endpoint" fact={oc.authorizationEndpoint} />
              <FactRow label="Token endpoint" fact={oc.tokenEndpoint} />
              <FactRow label="PKCE" fact={oc.pkce} />
              <FactRow label="Refresh tokens" fact={oc.refreshTokenSupport} />
              <FactRow label="Token expiry" fact={oc.tokenExpiry} />
            </dl>
            <div className="mt-10 grid gap-10 md:grid-cols-2">
              <div>
                <Sub>Supported flows</Sub>
                <ul className="space-y-2 text-sm leading-relaxed">
                  {oc.supportedFlows.map((f, i) => <li key={i}>{f.value}<Ev status={f.evidenceStatus} ids={f.sourceIds} /></li>)}
                </ul>
              </div>
              <div>
                <Sub>Redirect URI rules</Sub>
                <ul className="space-y-2 text-sm leading-relaxed">
                  {oc.redirectUriRules.map((f, i) => <li key={i}>{f.value}<Ev status={f.evidenceStatus} ids={f.sourceIds} /></li>)}
                </ul>
              </div>
            </div>
            {oc.clientCredentialNotes.length > 0 && (
              <Notice tone="ink" className="mt-8">
                <ul className="space-y-1">{oc.clientCredentialNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>
              </Notice>
            )}
            <Sub className="mt-12">Scopes and permissions</Sub>
            {oc.scopes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No scope strings listed. Some providers use capability toggles instead of scopes; see the notes above.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-y border-rule text-left">
                    <tr className="eyebrow"><th className="py-2.5 pr-4 font-normal">Scope</th><th className="py-2.5 pr-4 font-normal">Sensitivity</th><th className="py-2.5 pr-4 font-normal">What it allows</th><th className="py-2.5 font-normal">Evidence</th></tr>
                  </thead>
                  <tbody>
                    {oc.scopes.map((s, i) => (
                      <tr key={i} className="border-b align-top">
                        <td className="py-3 pr-4"><code className="font-mono text-[13px] break-all">{s.value}</code></td>
                        <td className="py-3 pr-4"><Tag tone={SENS_TONE[s.sensitivity] ?? "muted"}>{s.sensitivity}</Tag></td>
                        <td className="py-3 pr-4 leading-relaxed">{s.description}{s.approvalImpact && <span className="mt-0.5 block text-xs text-muted-foreground">{s.approvalImpact}</span>}</td>
                        <td className="py-3"><span className="flex flex-wrap items-baseline gap-1.5"><EvidenceLabel status={s.evidenceStatus} /><SourceRefs ids={s.sourceIds} /></span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <Section id="approval" n={5} title="Approval and verification" intro="Provider verification, marketplace review and workspace-admin approval are different gates with different owners.">
            <ul className="grid border-t md:grid-cols-2 md:gap-x-10">
              {g.approval.approvalTypes.map((a, i) => (
                <li key={i} className="print-break border-b py-4 text-sm">
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="eyebrow">{a.type.replace(/_/g, " ")}</span>
                    <Tag tone={REQ_TONE[a.requirement] ?? "muted"}>{a.requirement.replace("_", " ")}</Tag>
                  </div>
                  <h3 className="mt-2 font-medium">{a.name}</h3>
                  <p className="mt-1 leading-relaxed text-muted-foreground">{a.description}</p>
                  <p className="mt-2 text-xs"><span className="text-muted-foreground">Triggered by:</span> {a.when}</p>
                  <div className="mt-2 flex items-baseline gap-1.5"><EvidenceLabel status={a.evidenceStatus} /><SourceRefs ids={a.sourceIds} /></div>
                </li>
              ))}
            </ul>
            <div className="mt-10 grid gap-10 md:grid-cols-2">
              <div className="text-sm leading-relaxed">
                <Sub>Review timeline</Sub>
                {g.approval.publishedTimeline ? (
                  <p>
                    <span className="text-muted-foreground">Published by provider:</span> {g.approval.publishedTimeline.value}
                    <Ev status={g.approval.publishedTimeline.evidenceStatus} ids={g.approval.publishedTimeline.sourceIds} />
                  </p>
                ) : (
                  <p className="font-medium">The provider has not published a reliable review timeline.</p>
                )}
                <p className="mt-2">
                  <span className="text-muted-foreground">Planning estimate:</span> {formatRange(g.approval.estimatedTimeline)}
                  <Ev status={g.approval.estimatedTimeline.evidenceStatus} ids={[]} />
                </p>
                {g.approval.estimatedTimeline.assumptions.length > 0 && (
                  <ul className="mt-2 list-disc pl-4 text-xs text-muted-foreground">{g.approval.estimatedTimeline.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
                )}
                {g.approval.reviewStages.length > 0 && (
                  <>
                    <Sub className="mt-6">Review stages</Sub>
                    <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">{g.approval.reviewStages.map((s, i) => <li key={i}>{s}</li>)}</ol>
                  </>
                )}
              </div>
              <div className="space-y-8 text-sm leading-relaxed">
                {g.approval.noReviewCases.length > 0 && (
                  <div>
                    <Sub>Works without review</Sub>
                    <ul className="space-y-2">{g.approval.noReviewCases.map((f, i) => <li key={i}>{f.value}<Ev status={f.evidenceStatus} ids={f.sourceIds} /></li>)}</ul>
                  </div>
                )}
                {g.approval.submissionMaterials.length > 0 && (
                  <div>
                    <Sub>Submission materials</Sub>
                    <ul className="space-y-2">{g.approval.submissionMaterials.map((f, i) => <li key={i}>{f.value}<Ev status={f.evidenceStatus} ids={f.sourceIds} /></li>)}</ul>
                  </div>
                )}
              </div>
            </div>
            {g.approval.rejectionRisks.length > 0 && (
              <>
                <Sub className="mt-10">Rejection risks</Sub>
                <ul className="border-t text-sm">
                  {g.approval.rejectionRisks.map((r, i) => (
                    <li key={i} className="grid gap-x-6 gap-y-1 border-b py-3 leading-relaxed sm:grid-cols-2">
                      <span className="font-medium">{r.risk}</span>
                      <span className="text-muted-foreground">{r.mitigation} <SourceRefs ids={r.sourceIds} /></span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Section>

          <Section id="timeline" n={6} title="Readiness timeline" intro="What is in your control today, and what waits on someone else's review.">
            <ol className="border-t">
              {g.readinessTimeline.map((m, i) => {
                const gate = GATE[m.gate];
                return (
                  <li key={i} className="grid gap-x-6 gap-y-1 border-b py-3 text-sm sm:grid-cols-[2rem_minmax(0,1fr)_11rem_9rem]">
                    <span className="tnum font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                    <span className="font-medium">{m.label}</span>
                    <Tag tone={gate.tone} className="self-start pt-0.5">{gate.label}</Tag>
                    <span className="text-muted-foreground sm:text-right">{m.estimate}</span>
                  </li>
                );
              })}
            </ol>
          </Section>

          <Section id="handoffs" n={7} title="Agent and human" intro="“Agent did” lists only actions that were actually executed. Anything needing an account, identity, legal acceptance or submission is yours.">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-y border-rule text-left">
                  <tr className="eyebrow"><th className="py-2.5 pr-4 font-normal">Task</th><th className="py-2.5 pr-4 font-normal">Agent can do</th><th className="py-2.5 pr-4 font-normal">Agent did</th><th className="py-2.5 pr-4 font-normal">You?</th><th className="py-2.5 font-normal">Next action</th></tr>
                </thead>
                <tbody>
                  {g.humanHandoffs.map((h2, i) => (
                    <tr key={i} className="border-b align-top">
                      <td className="py-3 pr-4 font-medium">{h2.task}</td>
                      <td className="py-3 pr-4 text-muted-foreground">{h2.agentCanDo}</td>
                      <td className="py-3 pr-4">{h2.agentDid}</td>
                      <td className="py-3 pr-4">{h2.humanNeeded ? <Tag tone="warn">Yes</Tag> : <span className="text-muted-foreground">No</span>}</td>
                      <td className="py-3">{h2.nextAction}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="blockers" n={8} title="Blockers">
            <ul className="border-t">
              {g.blockers.map((b) => (
                <li key={b.id} className="print-break grid gap-x-10 gap-y-2 border-b py-5 text-sm leading-relaxed md:grid-cols-2">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-3">
                      <Tag tone={IMPACT_TONE[b.impact] ?? "muted"}>{b.impact} impact</Tag>
                      <span className="text-xs text-muted-foreground">Owner: {b.responsible} · {b.resolutionTested ? "resolution tested" : "resolution not tested"}</span>
                    </div>
                    <h3 className="mt-2 font-medium">{b.title}</h3>
                    <p className="mt-1 text-muted-foreground">{b.description}</p>
                    <p className="mt-2 text-xs"><span className="text-muted-foreground">When:</span> {b.whenItOccurs}</p>
                  </div>
                  <div>
                    <p className="eyebrow">How to resolve</p>
                    <p className="mt-1">{b.resolution}</p>
                    <div className="mt-2 flex items-baseline gap-1.5"><EvidenceLabel status={b.evidenceStatus} /><SourceRefs ids={b.sourceIds} /></div>
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          <Section id="evidence" n={9} title="Evidence and sources">
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
              {Object.entries(c.evidenceCounts).map(([k, n]) => (
                <span key={k} className="inline-flex items-baseline gap-1.5"><EvidenceLabel status={k as never} /> <span className="tnum font-mono text-xs">{n}</span></span>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{c.evidenceCoverage}% of material factual claims are backed by official docs or tests. Estimates are excluded.</p>

            <Sub className="mt-12">Investigation log</Sub>
            <ul className="border-t">
              {g.investigationResults.map((r, i) => (
                <li key={i} className="border-b py-3 text-sm [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <Tag tone={r.status === "success" ? "ok" : r.status === "blocked" ? "bad" : "muted"}>{r.status}</Tag>
                    <span className="font-medium">{r.action}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{r.method} · {r.timestamp.replace("T", " ").slice(0, 16)}</span>
                  </div>
                  {r.url && <p className="mt-1 font-mono text-[11px] break-all text-muted-foreground">{r.url}</p>}
                  <p className="mt-1 leading-relaxed">{r.observation}</p>
                  {r.humanAction && <p className="mt-1 text-warn">Human: {r.humanAction}</p>}
                </li>
              ))}
            </ul>

            {g.corrections.length > 0 && (
              <>
                <Sub className="mt-12">Corrections made during research</Sub>
                <ul className="border-t text-sm">
                  {g.corrections.map((x, i) => (
                    <li key={i} className="border-b py-3 leading-relaxed">
                      <p><span className="text-muted-foreground line-through">{x.original}</span> <span className="text-muted-foreground">→</span> {x.corrected} <SourceRefs ids={x.sourceIds} /></p>
                      <p className="mt-1 text-xs text-muted-foreground">{x.reason}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {g.uncertainties.length > 0 && (
              <>
                <Sub className="mt-12">Open questions</Sub>
                <ul className="border-t text-sm">
                  {g.uncertainties.map((u, i) => (
                    <li key={i} className="grid gap-x-6 gap-y-1 border-b py-3 leading-relaxed sm:grid-cols-[12rem_1fr]">
                      <span className="font-medium">{u.topic}</span>
                      <span>{u.detail} <span className="text-muted-foreground">To resolve: {u.howToResolve}</span></span>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <Sub className="mt-12">Sources ({g.sources.length})</Sub>
            <ol className="border-t">
              {g.sources.map((s) => {
                const href = safeHref(s.url);
                return (
                  <li key={s.id} id={`source-${s.id}`} className="grid scroll-mt-8 gap-x-6 border-b py-3 text-sm target:bg-[oklch(0.56_0.17_35/0.06)] sm:grid-cols-[3rem_1fr]">
                    <span className="font-mono text-xs text-muted-foreground">{s.id}</span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        {href ? (
                          <a href={href} target="_blank" rel="noopener noreferrer" className="link font-medium">
                            {s.title}<span className="text-muted-foreground"> ↗</span>
                          </a>
                        ) : (
                          <span className="font-medium">{s.title}</span>
                        )}
                        <Tag tone={s.sourceType === "secondary" ? "muted" : "ink"}>{s.sourceType.replace(/_/g, " ")}</Tag>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{hostOf(s.url)} · accessed {formatDate(s.accessedAt)}</p>
                      <blockquote className="mt-2 border-l pl-3 font-serif text-[15px] italic leading-snug text-muted-foreground">{s.excerpt}</blockquote>
                    </div>
                  </li>
                );
              })}
            </ol>
            {sourceById.size === 0 && <p className="text-sm text-muted-foreground">No verified sources.</p>}

            {versions.length > 1 && (
              <p className="no-print mt-8 text-xs text-muted-foreground">
                Versions:{" "}
                {versions.map((v, i) => (
                  <span key={v.slug}>
                    {i > 0 && " · "}
                    <Link href={`/guides/${v.slug}`} className={cn("link", v.slug === found.slug && "font-medium text-foreground")}>v{v.version} ({formatDate(v.created_at)})</Link>
                  </span>
                ))}
              </p>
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
