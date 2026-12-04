# OAuth Navigator — Implementation Plan

## Decisions
- **Stack:** Next.js 16 (App Router) · TypeScript · Tailwind v4 · shadcn/ui (Base UI) · Zod 4 · `pg` against Postgres (local PG16 in dev, Supabase Postgres in prod — same SQL migrations).
- **AI research:** Anthropic Messages API (`claude-opus-5-5`) with server-side `web_search` + `web_fetch` tools, behind a `ResearchProvider` interface (`lib/ai`).
- **Agent architecture:** one orchestrated pipeline, six stages. Each stage runs in its own bounded HTTP request (`POST /api/research/[id]/advance`) and persists state + events to Postgres — no reliance on in-memory work after a serverless response ends. The research page drives the run and polls events; a closed tab simply pauses the run, reopening resumes it.
- **Verification is code, not vibes:** source IDs must map to URLs actually retrieved; quotes from fetched documents are substring-checked; difficulty score and evidence coverage are computed deterministically from per-claim evidence.
- **Investigation:** server-side SSRF-guarded HTTP probes in production (Vercel can't run a browser); Playwright investigation script run locally for the seeded providers, results saved.

## Progress checklist
- [x] Scaffold, deps, shadcn
- [x] Guide Zod schema (`lib/schemas/guide.ts`) + seed validator
- [x] Provider research: GitHub, Notion, Slack, Gmail (docs/research/*.md + seed JSON)
- [x] SQL migration + seed script
- [x] Scoring (difficulty, coverage) + unit tests
- [x] SSRF-safe fetch + unit tests
- [x] Research pipeline (discovery → oauth research → investigation → verification → scoring → generation)
- [x] API routes
- [x] Pages: home, /apps, /guides/[slug], /research/[id], /methodology
- [x] Playwright investigation of seeded providers
- [x] Live runs against the real Anthropic API: Asana (by name), Linear (by website URL), Linear refresh → v2 (see docs/validation-report.md)
- [x] Validation report, PRODUCT_DECISIONS, README
- [x] lint, typecheck, tests, build
- [ ] Deploy — awaiting user authorization + Supabase/Vercel/GitHub accounts
