# OAuth Navigator

Look up an app and find out what it takes to let your AI agent act on your users' accounts: how hard the OAuth app setup is, how long until you can test and until external users can connect, what can block approval, and which steps an agent can do versus which need you. Every claim is labelled with its evidence and linked to its source.

- **Live app:** https://assignment-composio-sooty.vercel.app
- **Repository:** https://github.com/adityamaheshwari12345/assignment-composio
- **One-page summary:** [`docs/OAuth-Navigator-Submission.pdf`](docs/OAuth-Navigator-Submission.pdf) · **Demo script:** [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md)

## Try it
- **Hardest case:** [Gmail](https://assignment-composio-sooty.vercel.app/guides/gmail). Hours to a test connection, months to launch if the agent reads mail.
- **Context changes the answer:** [Slack](https://assignment-composio-sooty.vercel.app/guides/slack#path), with its scenario switcher (internal, public, Marketplace).
- **Generated live by the agent:** [Asana](https://assignment-composio-sooty.vercel.app/guides/asana) and its [research log](https://assignment-composio-sooty.vercel.app/research/7217c67b-35d1-4658-b715-ec34eafbd74a); [Linear v1](https://assignment-composio-sooty.vercel.app/guides/linear-v1) shows versioning after a refresh.
- **Any other app:** type a name or website on the home page. The agent researches it in about 4 minutes and publishes a shareable guide. Readiness: [`/api/health`](https://assignment-composio-sooty.vercel.app/api/health).

![Gmail guide](docs/screenshots/guides-gmail.png)

## What a guide gives you
- **Four separate timelines:** active effort, time to first test connection, external approval wait, time to production. Never one number.
- **A difficulty score** (Easy to Very hard) with a written reason and sources per dimension, or **Incomplete** when evidence is missing.
- **Approval gates** told apart: provider verification, marketplace review, customer-admin approval. Plus Composio managed-OAuth availability.
- **A setup checklist** with saved progress, OAuth endpoints and scopes (only when sourced), blockers with resolutions, and an **agent-vs-human** table.
- **Evidence on every claim:** Tested, Documented, Secondary, Estimated, Unverified or Blocked, with the investigation log, uncertainties and sources.
- Share by link, Markdown or print. Guides are versioned; a refresh publishes v(n+1) and old links point to the latest.

## Key decisions
Details: [`docs/PRODUCT_DECISIONS.md`](docs/PRODUCT_DECISIONS.md).
- **Four varied hand-researched apps** to calibrate the agent: customer-org approval (GitHub), user-chosen data access (Notion), distribution-dependent data limits (Slack), scope-dependent security review (Gmail). Two more (Asana, Linear) were generated live.
- **Effort is separate from approval wait**, because "can I start today?" and "when can my users connect?" have different answers.
- **Guides are keyed by app, distribution and scopes**, because context changed the answer more than the provider did.
- **Evidence is labelled per claim and enforced in code** for AI guides: citations must be documents the run actually retrieved, unsupported labels are downgraded, unsourced endpoints and scopes are dropped.
- **One staged agent with code-owned transitions**, one stage per request, saved to Postgres, so it runs on serverless hosting, resumes after failures and shows real progress.
- **The agent stops at sign-in.** It researches docs and probes public pages; registering apps, legal terms and submissions stay with you.

## What was tested
Details: [`docs/validation-report.md`](docs/validation-report.md), [`docs/evidence-audit.md`](docs/evidence-audit.md), [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md).
- 63 official sources for the four hand-researched guides; every registration entry point opened with HTTP and headless Chromium (all stop at sign-in, screenshotted).
- 5 live runs against the real Anthropic API. About 4–4.5 min and $2.5–2.8 per guide on Opus 5.5 (list price). Sonnet 5.5 was $0.85 with the same score but thinner official evidence.
- Manual audit of 25 AI-generated claims against their sources: 24 supported, 1 understated (a truncated fetch), 0 false.
- 61 unit and integration tests, an end-to-end browser suite and a post-deploy smoke test.

## What was learned
- **GitHub isn't "easy" for multi-tenant agents:** no provider review, but customer org owners must approve.
- **Slack's hard part is data access:** new non-Marketplace commercial apps get 1 request/min on message history, which pushes AI agents toward the Marketplace.
- **Gmail's difficulty depends on scopes:** even `gmail.metadata` is restricted and needs an annual security assessment; `gmail.send` doesn't.
- **Our own probes were fooled twice** by client-rendered pages showing "Loading…". Blank pages are now "unknown", never "accessible".
- **Retrieval isn't support:** code proves a cited page was fetched, not that it says what the claim says. The manual audit is that check.

## Limitations
- 6 guides, not 100. AI-generated guides aren't human-reviewed (the UI says so).
- Consoles are behind sign-in, so steps past it are Documented, not Tested. No approval was obtained.
- Long docs pages can be truncated at fetch time; one understatement was caused this way.
- A live run takes about 4 minutes. Runs are rate-limited and budget-capped.
- Not-found guide pages return HTTP 200 (the JSON API returns 404). Checklist progress is per browser.

## Setup
Node 20+ and Postgres 14+ (or Supabase).
```bash
npm install
cp .env.example .env.local   # DATABASE_URL, plus ANTHROPIC_API_KEY for live research
npm run db:migrate && npm run db:seed && npm run dev
```
Without a database the app still serves all guides read-only. Checks: `npm run lint && npm run typecheck && npm test && npm run build`.
Architecture, all commands, environment variables, deployment and security: [`docs/ENGINEERING.md`](docs/ENGINEERING.md).
