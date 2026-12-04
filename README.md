# OAuth Navigator

**From integration to production-ready OAuth.** Find out what it takes to let your AI agent act on your users' accounts *before* you start building. You get setup effort, approval wait and blockers as separate figures, with every requirement traced to official documentation.

## The problem
To connect users' Gmail, Slack or Notion accounts, a developer usually has to register an OAuth app and sometimes get it approved. The requirements are spread across many docs pages and change with context. Teams can't tell whether launch is an hour or a quarter away, which permissions trigger review, or which steps an agent can do versus which need a human.

## What it does
- **Four hand-researched guides** (GitHub, Notion, Slack, Gmail). They were picked to span self-serve setup through restricted-scope security assessments.
- **Live AI research** for any other app (by name or website). A staged agent researches official docs, probes the developer portal, drafts a structured guide and verifies its evidence. It then publishes the guide at a permanent, versioned URL.
- **Per guide:**
  - Decision summary with four separate timelines (active effort, time to first test, approval wait, time to production).
  - Explainable difficulty score.
  - Composio managed-OAuth status (shown only when verified) and integration paths.
  - Conditional guidance by scenario.
  - Prerequisites (required vs conditional) and an interactive checklist with saved progress.
  - OAuth endpoints and scopes (only when backed by a source).
  - Approval types (provider vs marketplace vs workspace admin).
  - Readiness timeline, agent-vs-human table and blocker resolution centre.
  - Investigation log, corrections, uncertainties and sources.
  - Export: copy link, copy or download Markdown, print.
- **Evidence labels on every claim** (Tested, Documented, Secondary, Estimated, Unverified, Blocked). For AI-generated guides these are enforced in code, not trusted from the model.

## Live application
**Not deployed yet.** Deployment needs a Supabase project, a Vercel account and an Anthropic API key (see [Deployment](#deployment)).

## Screenshots
| | |
|---|---|
| ![Home](docs/screenshots/home.png) | ![Gmail guide](docs/screenshots/guides-gmail.png) |
| ![Slack: conditional guidance](docs/screenshots/guides-slack-path.png) | ![Gmail: agent vs human](docs/screenshots/guides-gmail-handoffs.png) |
| ![Directory](docs/screenshots/apps.png) | ![Mobile](docs/screenshots/mobile-guide.png) |
| ![Live-generated Asana guide](docs/screenshots/guides-asana.png) | ![Live research run log](docs/screenshots/research-live-run.png) |

Investigation screenshots of each provider's sign-in wall are in `docs/research/screenshots/`.

## Architecture
```
Browser ──► Next.js (App Router, server components)
              │
              ├─ GET  /api/apps, /api/guides/[slug]        ◄── Postgres (apps, guides[versioned], sources)
              ├─ POST /api/research        → validate, SSRF-check URL, reuse matching guide, rate-limit, create run
              ├─ POST /api/research/[id]/advance  → executes ONE stage, persists state + events, returns
              ├─ GET  /api/research/[id](/events) → status + real event log (polled by the research page)
              ├─ POST /api/research/[id]/retry    → resume a failed run from its failed stage
              └─ POST /api/guides/[slug]/refresh  → new run; publishes a new version, old URL stays valid

Pipeline (lib/agents/orchestrator.ts), one orchestrated agent:
 1 discovery ─► 2a oauth_research ─► 2b approval_research ─► 3 investigation ─► 4 drafting ─► 5 verification+scoring+publish
   Claude +       Claude + web_search/web_fetch               SSRF-guarded      Claude,        code: citations ⊆ retrieved docs,
   web tools      (provenance of every retrieved doc logged)  HTTP probes       Zod-structured quote check, downgrade unsupported,
                                                                                output         drop unsourced endpoints/scopes,
                                                                                               compute difficulty + coverage
```
- **Serverless-safe.** Each stage fits in one request (`maxDuration` 300 s) and is saved before the next begins. A lease column prevents double execution. Nothing relies on background work after a response ends.
- **Provider abstraction.** `lib/ai/provider.ts` defines `ResearchProvider`; `lib/ai/anthropic.ts` implements it with `claude-opus-5-5`, server-side `web_search` and `web_fetch`, and server-side refusal fallback.
- **Guides are keyed by app + distribution + permission set.** They are not reused across contexts.

Code map: `lib/schemas/guide.ts` (contract) · `lib/agents/*` (pipeline) · `lib/scoring` (difficulty and coverage) · `lib/security/safe-fetch.ts` · `lib/db/*` · `app/*` (pages and API) · `components/*` · `data/seed-guides/*.json` · `supabase/migrations/*.sql`.

## Local setup
Requires Node 20+ and Postgres 14+ (or a Supabase project).
```bash
npm install
cp .env.example .env.local          # set DATABASE_URL (+ ANTHROPIC_API_KEY for live research)
createdb oauth_navigator            # skip if using Supabase
npm run db:migrate                  # applies supabase/migrations/*.sql
npm run db:seed                     # loads the 4 researched guides
npm run dev                         # http://localhost:3000
```
Checks: `npm run lint && npm run typecheck && npm test && npm run build`

- `npm test` includes pipeline integration tests that need a local database: `createdb oauth_navigator_test`, or set `TEST_DATABASE_URL`.
- End-to-end: `npm start` with `PORT=3100`, then `BASE=http://localhost:3100 npx tsx scripts/e2e.ts`.
- Seed-guide schema check: `npm run validate:seeds`.
- Browser investigation of the seeded providers (local only): `npx playwright install chromium && npx tsx scripts/investigate.ts && npx tsx scripts/merge-investigations.ts`.

## Environment variables
| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string. On Vercel + Supabase use the transaction pooler URL (port 6543). |
| `DATABASE_SSL` | Supabase: `true` | Enables TLS for the DB connection. |
| `ANTHROPIC_API_KEY` | for live research | Server-side only. Web search must be enabled for the org in the Claude Console. Without it, seeded guides work and new research shows a clear error. |
| `RESEARCH_MODEL` | no | Default `claude-opus-5-5`. |
| `RESEARCH_MAX_SEARCHES` / `RESEARCH_MAX_FETCHES` | no | Per-run caps (default 6 / 8), split across the two research stages. |
| `RESEARCH_RATE_LIMIT_PER_HOUR` | no | Research runs per visitor per hour (default 5). |

## Deployment
1. Create a Supabase project and run `supabase/migrations/0001_init.sql` in its SQL editor (or `npm run db:migrate` with its connection string). Then run `npm run db:seed`.
2. Push to GitHub and import the repo into Vercel. Set the env vars above. RLS is enabled, and the app only connects server-side.
3. Open `/guides/gmail` and run a live research query to verify.

## Product decisions
Short version below; details in [`docs/PRODUCT_DECISIONS.md`](docs/PRODUCT_DECISIONS.md).
- **Four apps** were chosen to stress different kinds of difficulty: app-type choice and customer-org approval (GitHub), user-selected data access (Notion), distribution-dependent data limits (Slack), scope-dependent security review (Gmail).
- **Active effort is separate from approval wait** because "can I start today?" and "when can customers connect?" have different answers (Gmail: hours vs months).
- **Evidence is labelled per claim** because one official link shouldn't vouch for ten guesses. Coverage is a share of backed claims, not a probability of correctness.
- **Conditional guidance**, because context changed the answer more than the provider did.
- **One staged agent with code-owned transitions.** The work is a fixed sequence, so model-chosen control flow or multiple agents would add failure modes without adding capability.
- **Excluded:** automated registration and submission (external consequences, needs your identity), token management (Composio's job), user accounts.

## What was tested
See [`docs/validation-report.md`](docs/validation-report.md).
- Official docs research for all four providers (63 cited sources in total).
- Every registration entry point opened with real HTTP fetches and headless Chromium. All four consoles stop at a sign-in wall, which is logged and screenshotted. No app was registered and no approval obtained.
- **Live research against the real Anthropic API:** Asana by name (Moderate 42/100, 15 verified sources, ~11.5 min including retries after fixes), Linear by website URL (~4.5 min, published as partial because Linear documents no compliance requirements), and a Linear refresh that published v2 while v1 stayed valid. Each run used roughly 400k input / 52k output tokens.
- The live runs found 7 bugs, all fixed and covered by tests: API schema limits for structured output, a probe false positive on a client-rendered page, duplicate event rendering, a misleading "0+ days" range and mobile overflow.
- Lint: 0 problems. Typecheck: 0 errors. Unit + integration tests: 45/45. Production build: OK. End-to-end browser checks: all pass.

## What was learned
- **GitHub isn't "easy" for multi-tenant agents.** It scored Moderate (33). There's no provider review, but customer org owners must approve OAuth apps or install GitHub Apps.
- **Notion has no review gate**, but agents only see pages users explicitly share, and the "Any workspace" setting is irreversible.
- **Slack's hard part is data access, not installation.** New non-Marketplace commercial apps get 1 request/min and 15 messages on history endpoints (since 2025-05-29), which pushes public AI agents toward the Marketplace (10+ installs, published review up to ~10 weeks).
- **Gmail difficulty depends on the scopes.** Even `gmail.metadata` is restricted and requires an annual third-party security assessment. `gmail.send` is only sensitive.
- **Our own automation made a mistake, twice.** The first Playwright pass called Notion's dashboard "public" before the client-side app had rendered, and the live HTTP probe did the same for Linear's console. Blank client-rendered pages are now reported as unknown, never as accessible.
- **Linear is "Incomplete", and that is correct.** It publishes no compliance or security-review requirements for third-party apps, so the pipeline leaves that dimension unscored instead of guessing.

## Limitations
- **Library size:** 4 hand-researched guides plus whatever is generated live. Not 100.
- **Approval timelines:** only provider-published stage timelines are quoted (e.g. Google sensitive-scope review "up to 10 days", Slack Marketplace "up to 10 business days" + "up to 10 weeks"). End-to-end figures are labelled estimates. No provider approval was actually obtained.
- **Login walls:** developer consoles require sign-in, so steps beyond them are documented, not tested.
- **Research provider:** depends on the Anthropic API, web search availability and its index. A run takes about 4–5 minutes and roughly 400k input tokens, and runs are rate limited. Only three live runs have been made so far (Asana, Linear twice).
- **Hosting:** serverless functions can't run a browser, so production investigation uses HTTP probes. Stage duration is capped at 300 s.
- **SSRF guard:** DNS is validated before fetch but not pinned (a theoretical rebinding window). Acceptable for probing public developer portals; documented in code.
- **Not-found guide URLs** render a not-found page but return HTTP 200 (streaming sends the status before the lookup finishes). The JSON API returns a real 404.
- **No user accounts:** checklist progress is per browser.

## Roadmap to 100 guides
Batch-generate with provider-family research templates → human review queue before an "AI-generated" guide is promoted → monthly scheduled re-verification with diffs on high-impact claims (versioned URLs keep links stable) → developer feedback per step ("worked" becomes Tested evidence) → change monitoring on cited official pages.
