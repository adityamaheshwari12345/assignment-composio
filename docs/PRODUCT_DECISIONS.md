# Product decisions

## The problem, restated
A developer building an AI agent needs to know three things before committing to an integration: **can I start today**, **when can real users connect**, and **what will stop me**. The documentation answers these indirectly and across many pages. The answers also depend on context (who the users are, which permissions, whether the app is distributed publicly), which most docs leave implicit.

## Why these four applications
They form a deliberate spread, so the product has to handle very different shapes of "hard":

| App | What it tests in the product |
|---|---|
| GitHub | The "easy" baseline. Exposes the **app-type choice** (GitHub App vs OAuth App) and **customer-side org approval**, which sits outside the provider. |
| Notion | No provider review, but real friction from **user-selected page access** and an **irreversible installation setting**. Shows that "approval required" and "difficulty" are different axes. |
| Slack | Distribution is self-serve, but **data-access limits and API terms** depend on Marketplace status. Shows that distribution can change feasibility, not just paperwork. |
| Gmail | **Scope-dependent** verification, up to an annual third-party security assessment. Shows that one provider can be easy or very hard depending on the scope set. |

## Why active effort and approval wait are separate
"How long will Gmail take?" can honestly be answered "1–4 hours" (to a working test connection) or "4–16 weeks" (to public launch). A single number is wrong for both planning questions. Splitting **active effort / time to first test / approval wait / time to production** lets a team start building immediately while review runs in parallel. That is the "test-ready vs production-ready" differentiator. Provider-published timelines are quoted; everything else is labelled as an estimate with its assumptions.

## Why evidence is classified per claim
A guide that is "verified" as a whole invites over-trust: one official link can launder ten guesses. Each requirement, step, scope and cost carries its own label (Tested, Documented, Secondary, Estimated, Unverified, Blocked). Coverage is computed from those labels. The labels for AI-generated guides are enforced in code, not trusted from the model:
- Citations must point to documents retrieved in that run.
- Quotes are checked against the fetched text.
- "Tested" is reserved for actual probes.

During validation, our own Playwright script produced a false "publicly accessible" result for Notion. That is the kind of error this discipline is meant to surface (see `validation-report.md`).

## Why conditional guidance matters
The research showed that **context changes the answer more than the provider does**:
- Gmail send-only vs read access.
- Slack internal vs unlisted vs Marketplace.
- Notion selected-workspace vs "Any workspace".

The product therefore:
1. Asks for an optional use case, distribution and permissions, with a clearly disclosed default (public multi-user agent).
2. Shows per-scenario guidance on every guide.
3. Stores guides per (app, distribution, permission set), so an internal-tool guide is never served to someone building a public app with restricted scopes.

## Why this agent architecture
- **One orchestrated agent, six stages, plain code in between.** The work is a fixed sequence (identify → research config → research approval → probe → draft → verify). It doesn't need model-chosen control flow or multiple cooperating agents, and code-owned transitions make every status on the progress page real.
- **Each stage is one bounded HTTP request, persisted to Postgres.** The pipeline never depends on in-memory work surviving a serverless response. A run whose tab closes simply pauses, and a failed stage retries from where it stopped.
- **Research and structuring are separate calls.** Tool-using research produces notes plus a provenance log of every retrieved document. A second call with no tools produces schema-validated JSON. Provenance is therefore captured mechanically rather than self-reported.
- **Provider abstraction.** The pipeline depends on a `ResearchProvider` interface. Anthropic (Claude with server-side web search and fetch) is the implementation; another LLM plus a search service can be swapped in.
- **Investigation is honest about its limits.** Serverless hosting can't run a browser, so production uses SSRF-guarded HTTP probes. Playwright runs locally for the seeded guides. Neither ever signs in or submits anything.

## Why hand-researched and AI-generated guides are labelled differently
The two kinds of guide are checked differently:
- **Hand-researched guides** had their sources cross-checked and their entry points tested in a browser.
- **AI-generated guides** have every citation checked by code against what the run retrieved, but no human has reviewed them.

Code proves **retrieval**, not **support**. The manual audit of 25 AI-generated claims found 0 false claims but 1 understatement (`evidence-audit.md`). Showing a badge, a notice and a link to the full research log lets the reader decide how much to trust the guide, without hiding the AI guides or over-selling them.

## Why published versions are immutable
A shared link must keep meaning the same thing. Corrections ship as a new version (refresh): the old URL keeps working and points to the latest. The Linear refresh-token understatement is handled that way, not by editing v2 in place.

## Why Opus 5.5 stays the default model
A same-day benchmark on Asana showed:
- **Sonnet 5.5** was 66% cheaper and 45% faster, with the same difficulty score and correct key facts.
- **But** it fetched half as many official pages, and its evidence coverage dropped from 89% to 77%.

Evidence depth is the product's promise, so Opus stays the default. Sonnet is one environment variable away for review-backed batch work (`PERFORMANCE.md`).

## Why spending is capped in several layers
Live research costs about $2.5–2.8 per run, and the endpoints are public. Rate limits per IP are easy to get around, so the guard is layered:
- Per-IP hourly limit.
- Global daily run cap.
- Daily spend budget, checked before every paid stage.
- Retry cap and refresh cooldown.
- De-duplication of identical in-flight requests.
- A provider-side spend limit.

## What was excluded, and why
- **Automated registration and submission.** These have external consequences and need the developer's identity and legal acceptance. The product's job is to make the human step obvious, not to perform it.
- **Token management and an OAuth proxy.** That is Composio's managed-auth territory. The guide recommends it where we've verified availability.
- **User accounts.** Checklist progress lives in localStorage. Guides are public and shareable by URL, which is what a planning artifact needs.
- **Pre-generating 100 guides.** Breadth without validation would undercut the evidence promise. The pipeline, versioning and per-context keys are what scale to 100.

## Success metrics (proposed, not measured)
No usability testing has been performed; these are targets to instrument, not results.
- **North star:** % of guide sessions where the developer identifies their next actionable step (proxy: clicks "Open official page" on a step, or checks a step, within the session).
- Time to understand requirements (time from guide open to first step action) · time to generate a new guide · successful generation rate · official-source coverage · material factual error rate (from developer reports) · % of blockers with an actionable resolution · checklist completion rate · share rate (copy link or Markdown) · % of runs needing human input.

## Scaling to 100 guides
1. **Batch-generate** the next 96 with the live pipeline, using provider-category research templates (Google-family, Atlassian-family, Microsoft identity platform…).
2. **Human review queue**: AI-generated guides publish as "AI-generated" and are promoted after a reviewer checks high-impact claims (approval, costs, restricted scopes).
3. **Scheduled re-verification**: re-run stages 2–6 monthly, diff against the last version, and flag changes to high-impact claims for review. Versioned URLs keep old links stable.
4. **Developer feedback**: "this was wrong / this worked" on each step. A confirmed "worked" becomes **Tested** evidence.
5. **Change monitoring** on cited official pages (hash the fetched text) to trigger targeted refreshes.
