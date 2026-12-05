import type { Metadata } from "next";
import { EvidenceLabel } from "@/components/evidence-label";
import { DIFFICULTY_DIMENSIONS, type EvidenceStatus } from "@/lib/schemas/guide";
import { EVIDENCE_META } from "@/lib/format";

export const metadata: Metadata = { title: "Research methodology" };

function H({ id, children }: { id: string; children: React.ReactNode }) {
  return <h2 id={id} className="scroll-mt-8 mt-14 border-t border-rule pt-5 text-[28px] leading-tight">{children}</h2>;
}

export default function Methodology() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-14 text-[16px] leading-relaxed [&_b]:font-medium [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
      <p className="eyebrow">Methodology</p>
      <h1 className="mt-3 text-4xl sm:text-5xl">How guides are researched</h1>
      <p className="font-serif text-xl leading-snug text-muted-foreground">
        How OAuth Navigator turns scattered provider documentation into a launch plan, and where it stops short of certainty.
      </p>

      <H id="pipeline">The research pipeline</H>
      <p>Every guide — hand-researched or generated live — goes through the same stages. Live runs use one orchestrated agent (Claude with server-side web search and web fetch). Each stage runs in its own server request and is persisted before the next begins.</p>
      <ol className="mt-3 list-decimal space-y-1 pl-5">
        <li><b>Discovery</b> — identify the exact application, its official domain, developer docs and OAuth support. Ambiguous names stop and ask you to choose; unknown apps fail rather than guess.</li>
        <li><b>OAuth research</b> — registration, endpoints, PKCE, refresh tokens, redirect rules and scopes from official docs.</li>
        <li><b>Approval research</b> — provider verification, marketplace review, workspace-admin controls, compliance and costs; plus a check of Composio&apos;s docs for managed OAuth.</li>
        <li><b>Setup investigation</b> — read-only probes of the registration page, developer portal and docs. We record exactly where a sign-in wall appears.</li>
        <li><b>Drafting</b> — structured output validated against a strict schema.</li>
        <li><b>Verification &amp; scoring</b> — deterministic checks in code (below), then difficulty and evidence coverage are computed and the guide is published at a versioned URL.</li>
      </ol>

      <H id="sources">How sources are discovered and prioritised</H>
      <ul>
        <li>Official provider documentation, policy pages and help centres come first. Search snippets alone are never treated as sufficient for high-impact claims (approval requirements, security assessments, costs, timelines, scopes).</li>
        <li>A source is classified <i>official</i> only if its registrable domain matches the provider domains established in discovery — the classification is computed, not taken from the model.</li>
        <li>Composio&apos;s managed-OAuth status is only shown as available when a retrieved docs.composio.dev page confirms it.</li>
        <li>All web content is treated as untrusted data. Instructions found on pages are ignored.</li>
      </ul>

      <H id="verification">Evidence verification</H>
      <p>Before any AI-generated guide is saved, code (not the model) enforces:</p>
      <ul>
        <li>Every cited URL must be a document the research tools actually retrieved in that run. Others are removed and logged as corrections.</li>
        <li>Quoted excerpts are matched against the fetched page text; unmatched quotes are labelled as paraphrase.</li>
        <li>A claim marked <i>Documented</i> without an official source is downgraded to Secondary or Unverified. The model can never mark anything <i>Tested</i>.</li>
        <li>Endpoints and scope strings without a supporting source are removed — we prefer a visible gap to a plausible fabrication.</li>
        <li>A review timeline is labelled “published” only when an official page states it. Otherwise: <i>Provider has not published a reliable review timeline.</i></li>
        <li>The agent can never be recorded as having completed a human step (sign-in, registration, verification, submission).</li>
      </ul>

      <H id="evidence">Evidence classification</H>
      <ul className="!list-none !pl-0">
        {(Object.keys(EVIDENCE_META) as EvidenceStatus[]).map((k) => (
          <li key={k} className="flex items-start gap-2"><EvidenceLabel status={k} className="mt-1.5 w-32 shrink-0" /> {EVIDENCE_META[k].description}</li>
        ))}
      </ul>
      <p>Labels are applied per claim and per step, never to a whole guide. <b>Evidence coverage</b> is the percentage of material factual claims (prerequisites, steps, blockers, costs, approval requirements, OAuth values, scopes) backed by official documentation or actual tests. Estimates are excluded. Coverage is <i>not</i> the probability that a guide is correct.</p>

      <H id="difficulty">Difficulty score</H>
      <p>A product-defined, explainable heuristic — not an industry standard. Each dimension is scored 0–5 with a written reason and sources:</p>
      <table className="mt-3 w-full text-sm">
        <thead className="border-y border-rule text-left"><tr className="eyebrow"><th className="py-2 font-normal">Dimension</th><th className="font-normal">Weight</th></tr></thead>
        <tbody className="[&_tr]:border-b">{DIFFICULTY_DIMENSIONS.map((d) => <tr key={d.key}><td className="py-1.5">{d.label}</td><td>{d.weight}%</td></tr>)}</tbody>
      </table>
      <p className="font-mono text-sm">score = Σ (dimension score / 5 × weight)</p>
      <p>0 = no meaningful barrier · 1 = minimal · 2 = standard configuration · 3 = multiple requirements · 4 = significant external dependencies · 5 = extensive review, compliance or security requirements.</p>
      <p>0–25 Easy · &gt;25–50 Moderate · &gt;50–75 Hard · &gt;75–100 Very hard. If any dimension lacks evidence it is marked <i>unknown</i> and the overall result is <b>Incomplete</b> (with a partial score shown) — unknown is never treated as easy. The score reflects the guide&apos;s context: the same provider can be Easy for internal testing and Very hard for a public app requesting restricted scopes.</p>

      <H id="timelines">Timeline estimation</H>
      <p>We never collapse everything into one duration. Four separate figures, each with min/max, units, assumptions, evidence status and sources:</p>
      <ul>
        <li><b>Active setup effort</b> — your hands-on time.</li>
        <li><b>Time to first test connection</b> — elapsed time until you can authorize a test account. Often hours, even when production takes weeks.</li>
        <li><b>External approval wait</b> — time waiting on provider or marketplace review.</li>
        <li><b>Time to production readiness</b> — until your intended external users can connect, accounting for work that runs in parallel with review.</li>
      </ul>
      <p>Provider-published timelines are cited verbatim. Planning estimates are labelled <i>Estimated</i> with their assumptions, and avoid false precision.</p>

      <H id="investigation">Setup investigation</H>
      <p>The agent only performs read-only GET requests against public URLs, through an SSRF-guarded fetcher (http/https only, no private or local addresses, every redirect re-validated, response size capped). It stops — and logs a human handoff — at sign-in, CAPTCHA, payment, identity verification, legal declarations and anything with external consequences. It never submits forms, registers apps or handles client secrets. For the four seeded providers, a local Playwright investigation additionally recorded what a real browser sees at each registration entry point.</p>

      <H id="refresh">Freshness, versioning and reuse</H>
      <ul>
        <li>Each guide shows its last-verified date. “Refresh” re-runs live research and publishes a new version; old versions keep their URLs.</li>
        <li>Guides are keyed by app, distribution model and requested permissions. A guide for an internal tool is not reused for a public app with restricted scopes.</li>
        <li>Checklist progress is stored locally in your browser.</li>
      </ul>

      <H id="limitations">Current limitations</H>
      <ul>
        <li>The library holds four hand-researched guides plus whatever has been generated live — not 100.</li>
        <li>No provider approval was actually obtained; approval timelines beyond those providers publish are planning estimates.</li>
        <li>Developer consoles are behind sign-in, so steps past the login wall come from documentation, not observation.</li>
        <li>Live research takes a few minutes and depends on the research provider&apos;s search index and availability; it is rate limited per visitor.</li>
        <li>Serverless hosting can&apos;t run a browser, so production investigations use HTTP probes; browser-based checks run locally.</li>
        <li>Providers change their docs. Treat guides as a planning aid and confirm with the cited sources before submitting for review.</li>
      </ul>
    </div>
  );
}
