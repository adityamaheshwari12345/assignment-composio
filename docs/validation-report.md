# Validation report

Date: 2026-12-04. Covers the four hand-researched guides, the two AI-generated guides (Asana; Linear v1 and v2), five live research runs, the pre-deployment security review and the product's functional tests. Related reports: [`evidence-audit.md`](evidence-audit.md) (manual claim checks) and [`PERFORMANCE.md`](PERFORMANCE.md) (tokens, latency, cost, model benchmark).

## How the research was validated

1. **Documentation research.** One research pass per provider used real web search/fetch. Every material claim in `data/seed-guides/<app>.json` cites a fetched page, quoted or tightly paraphrased. Notes are in `docs/research/<app>.md`.
2. **Entry-point investigation, two independent methods:**
   - Plain HTTP fetches made during research (`web_fetch` entries in each guide's investigation log; their timestamps are approximate to the minute).
   - A local headless-Chromium run with Playwright (`scripts/investigate.ts`), with results in `data/investigations/*.json` and screenshots in `docs/research/screenshots/`. No credentials were entered and no forms were submitted.
3. **Schema and reference checks.** `npm run validate:seeds` checks every guide against the Zod schema and confirms that every `sourceIds` reference resolves to a listed source.
4. **Independent spot-check of the highest-impact claim.** I re-fetched the Slack non-Marketplace rate-limit changelog myself, outside the research pass. It confirms "1 request per minute … maximum of 15 objects", effective 2025-05-29, for new non-Marketplace apps and new installs. Internal and Marketplace apps are unaffected.
5. **Reachability.** The end-to-end test fetches a sample of cited official URLs and checks they return HTTP 200.

## Findings

| Provider | Initial finding (hypothesis) | Verification method | Final finding | Evidence | Product implication |
|---|---|---|---|---|---|
| GitHub | Easy: standard OAuth app registration | Docs (docs.github.com, 13 sources); HTTP fetch and Playwright on `/settings/applications/new` and `/settings/apps/new` | Registration is self-serve with no GitHub review, as expected. GitHub recommends **GitHub Apps** over OAuth Apps. The real approval gate is **each customer org's owner**: OAuth App access restrictions are on by default for new orgs, and GitHub Apps must be installed by an org owner. Computed score is **33/100 = Moderate**, not Easy. | Documented (S3, S5, S10, S11); Playwright confirmed both registration pages redirect to `github.com/login` | Show the **app type choice** as a first-class decision, and model **customer-side admin approval** separately from provider approval. "No provider review" does not mean "no approval". |
| GitHub (detail) | OAuth Apps allow a single callback URL? | Docs | Up to 10 callback URLs. Expiring user tokens (8 h) with single-use refresh tokens (6 months) are now on by default for new OAuth Apps. The comparison page still calls OAuth tokens long-lived, so the docs contradict each other. | Documented; contradiction recorded as an uncertainty | Token-lifetime claims need a specific source and date. Kept as an open uncertainty rather than resolved by guess. |
| Notion | Moderate: integration capabilities and content permissions | Docs (developers.notion.com, 12 sources); HTTP fetch and Playwright on `notion.so/my-integrations` | **No Notion review is required to use OAuth.** Marketplace listing is optional (Notion says to expect a reply in 5–10 business days). The friction is the **page picker** (the agent sees only pages each user shares) and **Enterprise-only admin controls**. The "integrations" model has been renamed "connections", and the installation scope ("Any workspace") cannot be changed after creation. Score **28/100 = Moderate**, at the boundary with Easy. | Documented; Playwright confirmed a redirect to `app.notion.com/login?redirectURL=/developers/connections` | Difficulty and "approval required" are different questions. Notion's risk is product behaviour (data access), not review. Surface an **irreversible-setting warning** (installation scope) as a blocker. |
| Notion (method error) | n/a | Playwright | The first Playwright run classified the Notion dashboard as "publicly readable" because the client-side app hadn't rendered yet. On re-run with a network-idle wait, it showed a login wall. The script now flags blank pages as failed, never as success. | Screenshot `docs/research/screenshots/notion-1.png` | Automated investigation can produce false positives. A blank or unrendered page is "unknown", not "accessible". |
| Slack | Moderate–High: installation, distribution, marketplace review | Docs (docs.slack.dev and api.slack.com, 18 sources); HTTP fetch and Playwright on `api.slack.com/apps?new_app=1`; independent re-fetch of the rate-limit changelog | **Hard (55/100).** Installing to your own workspace and turning on public distribution are self-serve with no review. The difficulty comes from **data access**: since 2025-05-29, new non-Marketplace commercial apps get 1 req/min and 15 objects on `conversations.history`/`replies`. The API Terms (2025-10-10) prohibit LLM training on Slack data. Marketplace review is published at up to 10 business days plus up to 10 weeks, and needs 10+ active workspaces before you can submit. | Documented (S5, S10, S18); contradiction between S5/S18 and S7 about existing installs recorded | **Distribution model changes feasibility, not just paperwork.** A public AI agent reading Slack history is effectively pushed toward Marketplace listing. This finding motivated conditional (per-scenario) guidance as a core feature. |
| Gmail | High: sensitive/restricted scopes and verification | Docs (developers.google.com, support.google.com, 20 sources); HTTP fetch and Playwright on Google Cloud console pages | **Confirmed: Very hard (78/100)** for a public agent that reads mail. Every Gmail scope that reads mail, including `gmail.metadata`, is **restricted**, which means verification plus an annual third-party security assessment (CASA). `gmail.send` is only *sensitive*. Testing mode: 100 test users, and authorizations expire after 7 days. Unverified apps are capped at 100 new users over the project's lifetime. | Documented; Playwright confirmed a redirect to `accounts.google.com/v3/signin` | Difficulty must be computed **per scope set and distribution model**, not per provider. Guides are keyed by app + distribution + permissions for this reason. |
| Gmail (cost) | Gmail API free | Docs | Standard tier is free. Scaled-tier billing starts 2027-04-01. The only official CASA fee figure found ($500–$4,500) is on a Google Health API page, and the guide flags that caveat. | Documented, with the caveat attached | Cost claims carry their own evidence labels and context; nothing is presented as universally free. |

## Where investigation stopped

All 10 Playwright probes and the research HTTP fetches stopped at the same kind of boundary:

| Provider | Entry point | Observed (Playwright) |
|---|---|---|
| GitHub | `/settings/applications/new`, `/settings/apps/new` | Redirect to `github.com/login?return_to=…` (blocked) |
| Notion | `notion.so/my-integrations` | Redirect to `app.notion.com/login?redirectURL=/developers/connections` (blocked) |
| Slack | `api.slack.com/apps?new_app=1` | Sign-in wall on the same URL (blocked) |
| Gmail | `console.cloud.google.com/auth/overview`, `/apis/credentials` | Redirect to `accounts.google.com/v3/signin/identifier` (blocked) |
| All | Public docs pages | HTTP 200, readable |

No OAuth app was registered and no provider approval was requested or obtained. Steps beyond the sign-in wall are **Documented**, not **Tested**.

## Material uncertainties carried into the guides

- **GitHub:** OAuth App token-expiry defaults (registration docs vs comparison page).
- **Notion:** access-token lifetime isn't documented. Whether the live "public connection" form still asks for privacy policy, terms or support email is unverified (behind login).
- **Slack:** whether the 2025 rate limits apply to existing installs of unlisted apps (docs.slack.dev and the Japanese FAQ say no; the api.slack.com changelog says yes, from 2026-03-03). Which plans offer admin app approval. Composio's claim of a Slack-"approved" Standard app.
- **Gmail:** whether Workspace-admin trust exempts restricted-scope verification (the support page and developer docs conflict). The exact CASA cost and duration for Gmail specifically. Which scopes Composio's managed Gmail app covers and its verification status.

## Functional test results

| Scenario | Method | Result |
|---|---|---|
| Search a seeded app | e2e (`scripts/e2e.ts`) | Pass |
| Open a pre-built guide; key sections visible | e2e | Pass |
| Follow official source links | e2e (HTTP 200 on a sample) | Pass |
| Complete checklist steps, refresh, progress persists | e2e | Pass |
| Copy shareable URL; open in a fresh browser session | e2e | Pass |
| Copy guide as Markdown | e2e | Pass |
| Directory filters | e2e | Pass |
| Unsafe URL (private IP, localhost, odd port) | e2e and API curl and unit | Pass (rejected) |
| Missing API credentials | e2e, API, integration test | Pass: explicit error, no fake guide |
| Generate guide for an unfamiliar app (end to end, through the pipeline state machine) | Integration test against Postgres with a **scripted test-double provider** | Pass |
| Ambiguous app name / unknown app | Integration test (test double) | Pass: `needs_input` with candidates / `failed` with guidance |
| Malformed AI output, then retry resumes from the failed stage | Integration test (test double) | Pass |
| Hallucinated citation removed and claim downgraded | Unit and integration test | Pass |
| Concurrent stage execution prevented | Integration test | Pass |
| Live research against the real Anthropic API, by app name (Asana) | Live run, local dev server | Pass after fixes (see below): published `/guides/asana-v1` |
| Live research from an app website URL (`https://linear.app`) | Live run | Pass: published `/guides/linear-v1` (partial) |
| Refresh a published guide; old URL stays valid | Live run (Linear refresh) | Pass: `/guides/linear` → v2, `/guides/linear-v1` still served and links to latest |
| Researched app searched again | e2e | Pass: opens the persisted guide; no new run started |
| Conflicting provider docs | Seed guides (Slack, Gmail, GitHub) | Conflicts recorded as uncertainties and corrections, not silently resolved |

| Seeding is idempotent (all six guides, Linear v1+v2, research logs) | Fresh database, seeded 3 times; integration test | Pass: 7 guide versions and 124 events after every run. Found and fixed: jsonb key reordering made manual guides look "changed", creating spurious versions |
| Hand-researched vs AI-generated clearly distinguished | Visual check, directory and guide pages | Pass: badges everywhere; AI guides carry a notice and a link to the research log |
| Identical in-flight request joins the existing run | Integration test (route handler) | Pass |
| Per-requester limit, daily budget (new runs and paid stages), max retries, refresh cooldown | Integration tests | Pass |
| SSRF: DNS rebinding, redirect to a metadata IP, redirect to a non-standard port, hex IPv4-mapped IPv6 | Unit tests (mock dispatcher) and live probe (`localtest.me` resolves to 127.0.0.1) | Pass (blocked, including when the pre-check is bypassed) |
| API key never reaches the client | Production build `.next/static` scanned for the key value, plus 6 page and API responses | Pass: 0 hits |
| Secrets in Git history | `git log -p --all` scanned for key, token and connection-string patterns | Pass: none; only `.env.example` was ever committed |

Commands: `npm run lint` (0 problems) · `npm run typecheck` (0 errors) · `npm test` (61/61 passed) · `npm run build` (success) · `npx tsx scripts/e2e.ts` (all passed) · horizontal-overflow scan of 10 pages at 1360 px and 390 px (0 overflow).

## Live research runs (real Anthropic API, `claude-opus-5-5` with server-side web search/fetch)

Cost is calculated from measured tokens at list price (Opus 5.5: $4 / $20 per MTok, web search $10 per 1,000). It is not read from an invoice. Full breakdown: [`PERFORMANCE.md`](PERFORMANCE.md).

| Run | Input | Outcome | Duration | Tokens (in / out) | Retrieved docs | Published guide |
|---|---|---|---|---|---|---|
| `7217c67b…` | `Asana`, public, default use case | Completed. Moderate 42/100, evidence coverage 88.8%, 15 cited sources (all verified as retrieved) | 11 min 35 s wall clock, including 3 failed drafting attempts and the time spent fixing them (see below) | 368k / 52k | 49 | `/guides/asana-v1` |
| `cc27400f…` | `https://linear.app`, public | Partial: compliance dimension unscored (Linear publishes no compliance/security-review requirements for third-party apps), so difficulty = Incomplete; coverage 81.3% | 4 min 28 s | 423k / 53k | 60 | `/guides/linear-v1` |
| `e6f59430…` | Refresh of `linear` | Partial, same reason; coverage 80%; published as v2, v1 kept | 4 min 11 s | 398k / 52k | 59 | `/guides/linear-v2` |

What the verification stage did on these runs (all logged as events on the research page):
- Asana: 15/15 citations matched retrieved documents; 2 claims downgraded (a blocker the model labelled "tested" → "documented"; a Composio cost claim not backed by a composio.dev source). The drafting model also recorded a **correction** of its own research notes: the approval notes said the OAuth page could not be fetched, but the source registry shows it was.
- Asana investigation: `app.asana.com/0/my-apps` → HTTP 403 and a redirect to the login page (blocked). Developer docs: HTTP 200, public.
- Asana's App Directory "initial response within one week" is quoted because it was retrieved from Asana's docs. No end-to-end approval timeline is claimed.

### Bugs found by the live runs, and fixes
| # | Symptom | Cause | Fix | Test |
|---|---|---|---|---|
| 1 | Drafting failed: `400 … too many parameters with union types (17 … limit 16)` | The full guide schema has 17 nullable fields; the API caps strict structured output at 16 | A wire schema for drafting where optional strings use `""` instead of `null`, converted back after parsing (`lib/agents/draft-wire.ts`) | `tests/schema-limits.test.ts` counts union-typed parameters per schema |
| 2 | Drafting failed: `400 The compiled grammar is too large` | One schema for the whole guide | Drafting split into 4 smaller structured calls run in parallel and merged; plain-JSON + Zod validation (with one repair round) as a fallback if a part is still rejected | Same test file; pipeline integration test |
| 3 | One drafting part failed Zod validation twice in fallback mode | Part still too large | Part split again (summary vs paths); the error now includes the Zod issues so a failure is diagnosable | Retry resumed from the drafting stage and published |
| 4 | Linear's app-registration page probed as "Publicly accessible" | HTTP 200 for a client-rendered shell ("Loading…", 17 characters of text) | Pages with under 200 characters of visible text are reported as "unknown — client-rendered", never "accessible". Same rule as the Notion Playwright false positive | `tests/investigation.test.ts` |
| 5 | Research page logged duplicate React keys; events appeared twice | Poll timer and stage driver fetched the same event range concurrently | Events merged by id | Console clean on re-run (screenshot script) |
| 6 | Timeline showed "0+ days" | Open-ended range with min 0 | Shown as "Unknown"; other open ranges say "(upper bound unknown)" | `tests/format.test.ts` |
| 7 | Horizontal scroll on mobile (and Gmail on desktop) | Long URLs in investigation log and steps; grid tracks without `minmax(0,1fr)` | Wrapping + constrained grid columns | Overflow scan: 0 on all pages |

Two instrumented benchmark runs (Asana, Opus 5.5 vs Sonnet 5.5) are in `docs/benchmarks/`:
- Opus 5.5: $2.51, 239 s, coverage 88.8%.
- Sonnet 5.5: $0.85, 131 s, coverage 77.4%.

Both gave the same difficulty (45, Moderate), and the high-impact facts I checked were correct in both. Opus stays the default because of its deeper official-source evidence.

### Pre-deployment review findings (fixed)
| # | Finding | Fix | Test |
|---|---|---|---|
| 8 | Re-seeding created new versions of unchanged manual guides | Key-order-independent comparison | Seeded 3× on a fresh DB; integration test |
| 9 | SSRF: `http://[::ffff:127.0.0.1]/` passed, because WHATWG URL normalises it to `::ffff:7f00:1` | Hex-form mapped addresses, NAT64, 6to4 and IPv4-compatible addresses treated as non-public | `tests/safe-fetch.test.ts` |
| 10 | SSRF: DNS rebinding window (validate, then fetch by hostname) | Validation inside the socket's DNS lookup (undici `connect.lookup`), so the dialled IP is the validated IP | Unit test plus live check |
| 11 | Retry endpoint allowed unlimited paid retries; refresh had no cooldown; identical concurrent requests created separate paid runs; no global cap | `lib/security/limits.ts`: max retries, refresh cooldown, de-duplication, global daily run cap, daily spend budget re-checked before every paid stage | `tests/pipeline.test.ts` |
| 12 | Linear refresh-token lifetime understated ("unconfirmed"; the docs say 30 days) because the fetched page was truncated | Documented; the next refresh re-researches it. Fetch-limit change proposed, not applied (pipeline frozen) | Manual audit |

Harmless log noise: some `web_fetch` calls end with `url_not_in_prior_context` (the fetch tool only fetches URLs that appeared earlier in the conversation). These are logged as failed fetches, not hidden.
