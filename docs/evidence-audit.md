# Final evidence audit

Date: 2026-12-04. Method: a manual cross-check of a sample of claims from the two AI-generated guides. Each claim was compared with the official page it cites, re-fetched independently, outside the pipeline. The sample favours high-impact claims (endpoints, token rules, approval, distribution, managed OAuth).

## Retrieval is not support

The pipeline's verifier proves **retrieval**: every cited source is a document the run actually fetched or saw as a search result. Asana: 15/15 retrieved. Linear v2: 16/16. It does not prove **support**, meaning that the page says what the claim says. Its only support check is a verbatim-excerpt match, and few excerpts are verbatim (Asana 2 of 6, Linear v2 0 of 7; the rest are labelled paraphrases). This manual audit is therefore the support check.

| | Asana v1 | Linear v2 |
|---|---|---|
| Claims sampled | 12 | 13 |
| Supported by the cited source | 12 | 11 |
| Supported, with minor framing differences | (1 of the 12) | 1 |
| Understated (the source documents more than the guide says) | 0 | **1** |
| False | 0 | 0 |

## Asana v1 (`/guides/asana-v1`)

| # | Claim (label) | Cited | Check |
|---|---|---|---|
| 1 | Authorization endpoint `GET https://app.asana.com/-/oauth_authorize` (Documented) | R1 OAuth | Supported |
| 2 | Token endpoint `POST https://app.asana.com/-/oauth_token` (Documented) | R1 | Supported |
| 3 | PKCE S256 required for localhost, 127.0.0.1 and native URN redirects (Documented) | R1 | Supported: "must use PKCE (S256)" |
| 4 | Access token about 1 h, `expires_in` 3600 (Documented) | R1 | Supported |
| 5 | Refresh token long-lived; rotation and maximum lifetime not documented (Documented) | R1 | Supported. The page calls it "long-lived" and gives no expiry |
| 6 | HTTPS redirect URLs enforced; whether `http://localhost` is accepted is unverified (Documented / Unverified) | R1 | Supported. The page is silent on localhost, so Unverified is the right label |
| 7 | `state` required (in notes and steps) | R1 | Supported |
| 8 | App Directory: "initial response … within one week", not a final-approval timeline (Documented) | R27 Publish | Supported verbatim |
| 9 | **Contradiction:** "Publish your app" says you need to submit if the app should be available in any workspace beyond your organisation, while "Share your app" presents "Any workspace" as a setting with no review (Unverified, flagged as the key open question) | R27, R17, R31 | Supported. Both pages say what the guide reports, and the conflict is real |
| 10 | Enterprise admins can approve or block apps from the admin console (Documented) | R17 (+ secondary R35, R15) | Supported by the official R17. The secondary sources are extra |
| 11 | Composio-managed OAuth available for Asana (Documented) | R26 composio.dev | Supported: "Composio-managed OAuth available? Yes" |
| 12 | Response types `id_token` and `code id_token`, labelled "OpenID Connect" | R1 | Supported with a minor framing difference: the page lists the types, but that section doesn't use the words "OpenID Connect" |

## Linear v2 (`/guides/linear-v2`)

| # | Claim (label) | Cited | Check |
|---|---|---|---|
| 1 | Authorize `https://linear.app/oauth/authorize`, token `https://api.linear.app/oauth/token` (Documented) | R2 OAuth | Supported |
| 2 | Access tokens last 24 h (`expires_in` 86399) (Documented) | R2 | Supported |
| 3 | Refresh tokens rotate; all apps moved to refresh tokens on 2026-04-01; 30-minute replay window (Documented) | R2 | Supported |
| 4 | **"Refresh token lifetime is unconfirmed"** | R2 | **Understated.** R2 says "Each refresh token expires 30 days after issuance", and each refresh issues a new 30-day lifetime. See the correction below |
| 5 | PKCE `plain` or `S256`; client secret optional with PKCE (Documented) | R2, R54 | Supported |
| 6 | Client credentials: opt-in, app actor, 30 days, no refresh token (Documented) | R2 | Supported |
| 7 | `actor=app` installs are workspace-wide and need a workspace admin (Documented) | R10 Agents, R2 | Supported by R10: "admin permissions are required to complete the installation". R2 alone does not say this |
| 8 | Third-party application approvals exist on paid plans; members can request approval (Documented) | R56 | Supported: "Available to workspaces on any paid plan" |
| 9 | Integration Directory is optional and curated, separate from OAuth (Documented) | R21, R38 | Supported. The page does not make listing a requirement |
| 10 | Directory application is "a Google Form" | R21 | Minor detail: my fetch confirms "a submission form" and the integrations@linear.app address. The form provider wasn't visible in the page text |
| 11 | A "Public" toggle is needed for other workspaces to install (Secondary, third-party guides only) | R11, R22, R23, R27 | Labelled correctly. The official OAuth page says nothing about such a setting, which I confirmed. This is why the guide is marked partial |
| 12 | Composio-managed OAuth available; auth OAuth2 and API key (Documented) | R47 | Supported |
| 13 | Scope list (`read`, `write`, `issues:create`, `comments:create`, `admin`, `app:assignable`, `app:mentionable`, `customer:*`, `initiative:*`, `customView:read`) (Documented) | R2 | Supported, including the "app actor only" notes. Two details: R2 also lists `oauth:create`, which the guide omits. The guide notes that the app-actor scopes were "seen in a search snippet … but absent from the fetched page", which is more evidence of the fetch truncation described below |

### Correction: Linear refresh-token lifetime
- **What happened:** the OAuth-research stage fetched Linear's OAuth page, but the fetch tool truncated it at about 20,000 characters (`max_content_tokens: 12000`), before the refresh-token section. The stage correctly reported what it saw, "UNCONFIRMED". The discovery and approval stages did mention "30 days" from other retrievals, and the drafting stage chose the conservative reading.
- **Effect:** an understatement, not a false claim. Developers are told to handle `invalid_grant` and re-authorise, which is correct either way.
- **Correct fact:** refresh tokens expire 30 days after issuance, and each refresh issues a new token with a new 30-day lifetime (source: `https://linear.app/developers/oauth-2-0-authentication`).
- **Handling:** published versions are immutable. The next refresh of the Linear guide (allowed after the 24 h cooldown) will re-research it. Raising fetch limits for official domains is listed as optimisation #4 in `PERFORMANCE.md`.

## Source quality
- Asana v1 cites three third-party pages (an admin-console blog, a security guide, an integration doc). All are typed **secondary**, and every claim citing them also cites an official source, so their labels come from the official source.
- In the benchmark runs, both models cited a GitHub issue from another developer's take-home repository, and Sonnet also cited a GitHub pull request. The verifier labelled them **Secondary**, as designed, but the pipeline has no source-quality filter. Proposed fix: `PERFORMANCE.md` #6.

## Hand-researched guides: are the key nuances represented?

Checked in `data/seed-guides/*.json` (text and evidence labels):

| Guide | Nuance | Present | Label |
|---|---|---|---|
| GitHub | GitHub Apps recommended over OAuth Apps; customer-org owner approval and OAuth App access restrictions; 10 callback URLs; 8 h tokens with 6-month refresh, and the contradicting comparison page | Yes | Documented. The token contradiction is an open uncertainty |
| Gmail | Every mail-reading scope incl. `gmail.metadata` is restricted (annual CASA); `gmail.send` is sensitive; 100 test users; 7-day test authorisations; Scaled-tier billing from 2027-04-01; CASA $500–4,500 figure | Yes | Documented. The CASA fee keeps its caveat ("a Google page for the Google Health API … general Gmail pages did not state a price") |
| Slack | 1 request/min and 15 objects for new non-Marketplace commercial apps since 2025-05-29; Marketplace "up to 10 business days" + "up to 10 weeks"; 10+ workspaces; LLM-training prohibition | Yes | Documented. The rule for existing installs (2026-03-03 changelog vs FAQ) is an open uncertainty |
| Notion | No Notion review for OAuth; page picker limits what the agent sees; "Any workspace" can't be changed later; Marketplace reply in 5–10 business days; integrations renamed "connections" | Yes | Documented |

## Unresolved uncertainties carried into production
- **Asana:** whether an unlisted "Any workspace" app needs Asana review (the Publish and Share pages conflict); whether `http://localhost` redirects are accepted.
- **Linear:** whether a "Public" setting is required for other workspaces (third-party sources only); HTTPS requirement for production redirect URIs; maximum number of callback URLs.
- **Seeded guides:** unchanged from `validation-report.md` → "Material uncertainties".
