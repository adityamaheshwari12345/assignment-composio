# Engineering notes

Detail moved out of the README: architecture, commands, configuration, deployment and security.

## Architecture
```
Browser ──► Next.js (App Router, server components)
              │
              ├─ GET  /api/health                      → database + live-research readiness (no secrets)
              ├─ GET  /api/apps, /api/guides/[slug]        ◄── Postgres (apps, guides[versioned], sources)
              ├─ POST /api/research        → validate, SSRF-check URL, reuse matching guide, join identical in-flight run,
              │                                rate limits + global daily cap + spend budget, create run
              ├─ POST /api/research/[id]/advance  → executes ONE stage, persists state + events, returns
              ├─ GET  /api/research/[id](/events) → status + real event log (polled by the research page)
              ├─ POST /api/research/[id]/retry    → resume a failed run from its failed stage (max 2 retries, budget-checked)
              └─ POST /api/guides/[slug]/refresh  → new run (24 h cooldown); publishes a new version, old URL stays valid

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

- **Per-stage metrics.** Every stage records wall time, tokens, cache tokens, searches and fetches (`state.stageMetrics`).

Code map:
- `lib/schemas/guide.ts`: the guide contract
- `lib/agents/*`: the pipeline
- `lib/scoring`: difficulty and coverage
- `lib/security/{safe-fetch,limits}.ts`: SSRF guard, spending and abuse limits
- `lib/db/*`: database access, including `archive.ts` (import/export of generated guides)
- `app/*`: pages and API routes; `components/*`: UI components
- `data/seed-guides/*.json`: hand-researched guides
- `data/generated-guides/*.json`: AI-generated guides with their research runs
- `supabase/migrations/*.sql`: database schema

## All commands
Requires Node 20+ and Postgres 14+ (or a Supabase project).
```bash
npm install
cp .env.example .env.local          # set DATABASE_URL (+ ANTHROPIC_API_KEY for live research)
createdb oauth_navigator            # skip if using Supabase
npm run db:migrate                  # applies supabase/migrations/*.sql
npm run db:seed                     # loads all 6 guides (idempotent, safe to re-run)
npm run dev                         # http://localhost:3000
```
Checks: `npm run lint && npm run typecheck && npm test && npm run build`

**Offline mode (no database).** Running without `DATABASE_URL`, or with an unreachable database, still serves all 6 guides (7 versions, including Linear v1) and the full research logs of the AI-generated ones. They come from the same JSON files the seed loads (`data/seed-guides`, `data/generated-guides`), bundled into the server build. A banner says the app is offline. New research and refreshes need the database and return a clear 503. Try it with `npm run build && DATABASE_URL= npm start`.

- `npm test` includes pipeline integration tests that need a local database: `createdb oauth_navigator_test`, or set `TEST_DATABASE_URL`.
- End-to-end: `npm start` with `PORT=3100`, then `BASE=http://localhost:3100 npx tsx scripts/e2e.ts`.
- Post-deployment smoke test (all guide URLs, version history, research logs, URL safety): `BASE=https://<app> npx tsx scripts/smoke.ts`.
- Seed-guide schema check: `npm run validate:seeds`.
- Re-export AI-generated guides from a database: `npx tsx --env-file=.env.local scripts/export-generated.ts asana linear`.
- Model benchmark (spends API credits, refuses to run outside a `*bench*` database): `DATABASE_URL=postgres://localhost/oauth_navigator_bench npx tsx --env-file=.env.local scripts/benchmark.ts claude-sonnet-5-5 Asana`.
- Browser investigation of the seeded providers (local only): `npx playwright install chromium && npx tsx scripts/investigate.ts && npx tsx scripts/merge-investigations.ts`.

## Environment variables
| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | for research | Postgres connection string. If unset, the Supabase integration's `POSTGRES_URL` is used (with TLS). Without either, the app runs in read-only offline mode with the bundled guides. On Vercel + Supabase use the transaction pooler URL (port 6543). |
| `DATABASE_SSL` | Supabase: `true` | Enables TLS for the DB connection. |
| `ANTHROPIC_API_KEY` | for live research | Server-side only. Web search must be enabled for the org in the Claude Console. Without it, seeded guides work and new research shows a clear error. |
| `RESEARCH_MODEL` | no | Default `claude-opus-5-5`. |
| `RESEARCH_MAX_SEARCHES` / `RESEARCH_MAX_FETCHES` | no | Per-run caps (default 6 / 8), split across the two research stages. |
| `RESEARCH_RATE_LIMIT_PER_HOUR` | no | Research runs per visitor per hour (default 5). |
| `RESEARCH_GLOBAL_DAILY_RUN_LIMIT` | no | Research runs per day across all visitors (default 20). |
| `RESEARCH_DAILY_BUDGET_USD` | no | Daily spend cap at list price (default 30). Checked before every new run, retry and paid stage. |
| `RESEARCH_MAX_RETRIES` | no | Retries allowed per failed run (default 2). |
| `RESEARCH_REFRESH_COOLDOWN_HOURS` | no | Minimum hours between refreshes of the same guide (default 24). |

## Deployment
1. **Supabase:** create a project, then apply the schema and seed the guides with its connection string. Seeding loads all 6 guides, Linear's v1 and v2 history and the research logs:
   `DATABASE_URL=<supabase direct or session URL> DATABASE_SSL=true npx tsx scripts/migrate.ts && DATABASE_URL=… DATABASE_SSL=true npx tsx scripts/seed.ts`
2. **GitHub + Vercel:** push the repo and import it into Vercel. Set the env vars above, using the transaction-pooler `DATABASE_URL` (port 6543) and `DATABASE_SSL=true`. RLS is enabled, and the app only connects server-side.
3. **Claude Console:** set a monthly spend limit on the API key's workspace. This is the provider-side hard stop, on top of the app's own budget.
4. **Verify:** run `BASE=https://<app> npx tsx scripts/smoke.ts`, then one live research query for an app not yet in the directory.

## Security
- **Secrets.** `ANTHROPIC_API_KEY` and `DATABASE_URL` are read only in server code. The production build's client bundle and every page and API response were scanned for the key: 0 hits. Git history was scanned for key, token and connection-string patterns: none; only `.env.example` was ever committed. No OAuth client secrets are collected or stored.
- **SSRF (investigation probes).**
  - http/https only, on ports 80/443; no credentials in URLs, no local or single-label hosts.
  - Private, reserved, IPv4-mapped (dotted and hex), NAT64 and 6to4 addresses are refused.
  - Redirects are followed manually and every hop is re-validated.
  - The address is validated **at connect time**, inside the socket's DNS lookup, so DNS rebinding can't swap it after the check.
  - Response bodies are capped.
  - Tests cover rebinding, redirects to metadata IPs and port switches.
- **Spending and abuse.**
  - Per-requester hourly limit, a global daily run cap and a daily spend budget. The budget is checked before every new run, retry and paid stage.
  - At most 2 retries per run, and a 24 h refresh cooldown per guide.
  - Identical in-flight requests join the existing run, so the same research isn't paid for twice.
  - Each run is capped at 6 searches and 8 fetches.
- **Untrusted content.** Fetched pages are treated as data. The model is told to ignore instructions in them, and its output is schema-validated and citation-checked in code.
- **Database.** RLS is on. Only guide data has public read policies; research runs and events don't. The app connects server-side only.
