# Validation report

Date: 2026-12-04. Covers the four seeded providers and the product's functional tests.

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
| **Live research against the real Anthropic API** (e.g. Asana, or an app website URL) | Requires `ANTHROPIC_API_KEY` | **Not yet run.** No key was available in this environment. |
| Conflicting provider docs | Seed guides (Slack, Gmail, GitHub) | Conflicts recorded as uncertainties and corrections, not silently resolved |

Commands: `npm run lint` (0 problems) · `npm run typecheck` (0 errors) · `npm test` (33/33 passed) · `npm run build` (success) · `npx tsx scripts/e2e.ts` (all passed).
