# Gmail (Google OAuth) — research notes

Researched 2026-12-04 (manual research, WebFetch/WebSearch only). Guide: `data/seed-guides/gmail.json`.

## Initial hypothesis vs final finding

| | Hypothesis | Final finding |
|---|---|---|
| Overall difficulty | High: sensitive/restricted scopes and verification | **Confirmed, and scored "Very hard" for the default context** (public multi-tenant agent that reads and sends mail). It depends on the scope: a send-only agent (`gmail.send`, Sensitive) skips CASA, and an Internal-org agent is exempt from verification. |
| Test user limit (100?) | 100 | Confirmed: "limited to up to 100 test users" (S5). |
| 7-day refresh token in Testing | 7 days | Confirmed for both External and Testing: "Authorizations by a test user will expire seven days from the time of consent". Apps that request only name, email or profile are excepted (S3, S5). |
| Unverified cap (100 users?) | 100 | Confirmed, with a refinement: "100 new users in total". It applies over the project's lifetime and cannot be reset (S5, S6). |
| Endpoints | `accounts.google.com/o/oauth2/v2/auth`, `oauth2.googleapis.com/token` | Confirmed (S2). |
| Gmail API cost | (to verify) | **Changed:** the Standard Tier is free. From 2027-04-01, the Scaled Tier is billed at $0.10/$0.20/$0.50 per 1K requests (Light/Medium/Premium) beyond the daily no-charge allowances (S16, S17). |

## Official sources consulted
- S1 https://developers.google.com/workspace/gmail/api/auth/scopes: scope table.
  - Non-sensitive: `gmail.labels` and the add-on `current.action.compose` / `current.message.action` scopes.
  - Sensitive: `gmail.send` and the add-on metadata/readonly scopes.
  - Restricted: `https://mail.google.com/`, `gmail.readonly`, `gmail.compose`, `gmail.insert`, `gmail.modify`, `gmail.metadata`, `gmail.settings.basic`, `gmail.settings.sharing`.
  - States: "If you store restricted scope data on servers (or transmit), then you must go through a security assessment."
- S2 https://developers.google.com/identity/protocols/oauth2/web-server: covers the endpoints, `access_type=offline`, `prompt=consent`, `expires_in` (the sample shows 3920s) and the redirect URI rules: HTTPS except localhost, no raw IPs, no fragments or wildcards, and a public-suffix TLD. The part of the page that was fetched does not mention PKCE.
- S3 https://developers.google.com/identity/protocols/oauth2: Testing apps get a 7-day refresh token. There is a limit of 100 refresh tokens per account per client, and the oldest is invalidated silently. Tokens unused for 6 months expire.
- S4 https://developers.google.com/identity/protocols/oauth2/native-app: "Always use PKCE"; supports S256 and plain.
- S5 https://support.google.com/cloud/answer/15549945: Internal vs External user types, Testing vs In production status, the 100 test users, the lifetime cap of 100 new users, and the 7-day expiry.
- S6 https://support.google.com/cloud/answer/7454865: the unverified app screen; "limited to 100 new users until it is verified".
- S7 https://support.google.com/cloud/answer/13464321: requirements for brand and scope verification: verified domain, homepage, privacy policy, demo video, and an annual assessment for restricted scopes.
- S8 https://support.google.com/cloud/answer/13464323: exemptions: personal use, fewer than 100 users, development/testing/staging, service account, Internal, and admin-trusted apps.
- S9 https://support.google.com/cloud/answer/13461325: submission flow (Publish, then Prepare for Verification), justification, video.
- S10 https://support.google.com/cloud/answer/13465431: annual security assessment, AL1/AL2 assurance levels, revalidated every year, initiated by Google Trust & Safety.
- S11 https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification: "can potentially take several weeks"; brand verification "typically takes 2-3 business days"; reassessment every 12 months after the LOA; CASA.
- S12 https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification: "can take up to 10 days"; the demo video must be an unlisted YouTube video showing the client ID and the consent screen; homepage and privacy policy rules.
- S13 https://developers.google.com/terms/api-services-user-data-policy: Limited Use rules; these "do not apply" to apps used only within your own domain.
- S14 https://developers.google.com/workspace/workspace-api-user-data-developer-policy: no use of data to "create, train, or improve a machine learning or artificial intelligence model beyond that specific user's personalized model". This is the key constraint for AI agents.
- S15 https://knowledge.workspace.google.com/admin/apps/control-which-apps-access-google-workspace-data (redirected from support.google.com/a/answer/7281227):
  - App access levels: Trusted, Limited, Specific Google data, Blocked.
  - Admins can set Gmail to Restricted and can block high-risk scopes such as sending mail.
  - Admins can block unconfigured apps.
- S16 https://developers.google.com/workspace/gmail/api/reference/quota: 1.2M units/min per project and 6,000/min per user. Billing on the Scaled Tier starts 2027-04-01.
- S17 https://developers.google.com/workspace/guides/quota-pricing: per-bucket prices; the Standard Tier is never charged.
- S18 https://developers.google.com/health/app-verification: a **Google Health API** page. It says CASA takes 2-3 weeks (tier-2) or 4-6 weeks (tier-3), with assessor fees of $500-$4,500 USD. This is the only official figure found on price and duration. It is not Gmail-specific.
- S19, S20 docs.composio.dev managed-auth and Gmail toolkit pages: Gmail is listed under "Composio-managed OAuth available", with auth types OAUTH2 and S2S_OAUTH2. By default the consent screen uses Composio's OAuth app.

## What was attempted (console / registration)
| URL | Method | Outcome |
|---|---|---|
| https://console.cloud.google.com/auth/overview | web_fetch | 302 to `accounts.google.com/ServiceLogin?service=cloudconsole...`; sign-in required |
| https://console.cloud.google.com/apis/credentials | web_fetch | 302 to `accounts.google.com/ServiceLogin?service=cloudconsole...`; sign-in required |
| https://developers.google.com/workspace/gmail/api/pricing | web_fetch | 404; pricing found instead at `/workspace/guides/quota-pricing` |
| https://support.google.com/a/answer/7281227 | web_fetch | 301 to knowledge.workspace.google.com, which was then fetched |
| https://appdefensealliance.dev/casa | web_fetch | 301 to appdefensealliance.org/standards/casa. No cost, tier or timeline information there |

## Where investigation stopped and why
Every console step (creating the project, configuring the Auth Platform, creating the OAuth client) needs a signed-in Google account, so none was executed. No test connection, verification submission or CASA engagement was attempted. Playwright results are to be merged separately.

## Material uncertainties
- **Admin-installed / domain-wide exemption.** S8 lists admin-trusted and Marketplace-installed apps as exempt. S11 and S12 say domain-wide installation does *not* remove verification for sensitive or restricted scopes. These conflict.
- **"Fewer than 100 users" exemption.** It appears only in S8. In practice it is the unverified, capped mode (warning screen, 100 new users over the project's lifetime).
- **CASA price and tier for a Gmail app.** The only official figure comes from the Health API page (S18). A forum thread quoted $540 for TAC Security Tier 2 and said the Tier 2 self-scan was removed. That thread is secondary, was not fetched, and is not used in the guide.
- **Composio's managed Gmail app.** Its scope coverage and verification status were not confirmed. The second half of the toolkit page was not read.
- **End-to-end timeline.** Google publishes timelines only for individual stages. The guide's 4-16 weeks to production is a planning estimate.

## Genuine corrections
1. The difficulty depends on scope rather than applying to "Gmail" uniformly. `gmail.send` is Sensitive, `gmail.labels` is Non-sensitive, and `gmail.metadata` is Restricted even though it excludes message bodies (S1).
2. Gmail API cost changes. Older wording said there was no additional cost. Scaled Tier billing begins 2027-04-01 (S16, S17).
