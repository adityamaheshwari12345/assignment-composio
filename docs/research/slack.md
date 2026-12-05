# Slack — OAuth research notes

Researched 2026-12-04 (manual research, WebFetch/WebSearch only). Seed guide: `data/seed-guides/slack.json`.

## Initial hypothesis vs final finding

| | |
|---|---|
| Initial hypothesis | Moderate–High difficulty, driven by workspace installation, distribution and marketplace review. |
| Final finding | **Hard** for the default context (multi-tenant AI agent reading messages). Installing to your own workspace and turning on public (unlisted) distribution are both self-serve with no Slack review. The difficulty comes from three things: (1) since 2025-05-29, commercially distributed non-Marketplace apps are limited to **1 request/min and 15 objects** on `conversations.history`/`conversations.replies`; (2) the API Terms (effective 2025-10-10) ban training LLMs on API Data and bulk export, and point commercial distributors to the Marketplace; (3) Marketplace listing needs **10+ active workspace installs** and has a published review time of up to 10 business days plus up to 10 weeks. |

The hypothesis was partly right: Marketplace review is a real gate. It was wrong about where the friction comes from. Installation and distribution are easy. The real constraints are the data-access rate limits and the terms of service.

## Official sources consulted

- **Installing with OAuth** (https://docs.slack.dev/authentication/installing-with-oauth)
  - The authorize URL is `https://slack.com/oauth/v2/authorize`.
  - The code is exchanged through `oauth.v2.access`.
  - "The redirect_uri must use HTTPS", and a redirect URL can't contain `#`.
  - Bot scopes go in `scope=` and user scopes in `user_scope=`.
  - The code expires after 10 minutes.
  - A user-only flow uses `/oauth/v2_user/authorize` and `oauth.v2.user.access`.
- **oauth.v2.access** (https://docs.slack.dev/reference/methods/oauth.v2.access)
  - The call is a form-encoded POST to `https://slack.com/api/oauth.v2.access`. Slack recommends HTTP Basic auth for client credentials.
  - The response contains an `xoxb-` bot token, plus `authed_user` with an `xoxp-` token. It includes `refresh_token` and `expires_in` only when token rotation is on.
- **Token rotation** (https://docs.slack.dev/authentication/using-token-rotation)
  - Rotation is opt-in. Once on, tokens expire after 12 hours (43200 s) and are refreshed with `grant_type=refresh_token`.
  - "Token rotation may not be turned off once it's turned on."
- **PKCE** (https://docs.slack.dev/authentication/using-pkce)
  - PKCE is supported as an opt-in for public clients. S256 is the only method.
  - It can't be disabled without contacting Slack support.
  - When PKCE is on, the token exchange omits `client_secret`, and refresh tokens expire after 30 days.
- **Distribution** (https://docs.slack.dev/distribution)
  - The path is Manage Distribution → checklist → "Activate Public Distribution".
  - URLs must "support SSL".
  - Unlisted apps are not reviewed against Marketplace guidelines.
- **Marketplace review guide** (https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide)
  - The review runs in three stages: automated tests, then preliminary review ("up to 10 business days"), then functional review ("up to 10 weeks for new submissions and 6 weeks for published apps resubmitting changes"; times vary with volume).
  - To submit, the app must have 10+ active workspaces (active means used in the past 28 days).
  - A submission needs a demo video, test accounts and a reason for each scope. Legacy and restricted scopes are not accepted.
- **Marketplace guidelines** (https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements)
  - LLM apps need a disclaimer and must disclose the model, data retention, data tenancy and data residency.
  - Apps must not "use Slack data to train LLMs". Agent apps should store metadata and fetch data in real time.
  - Apps need a privacy policy, a public landing page and a public support page with a 2-business-day response time.
  - TLS 1.2 or later is required.
- **Rate-limit changelog, 2025-05-29** (https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps)
  - Non-Marketplace commercial apps get 1 request/min and 15 objects. Internal apps get 50+ rpm and 1,000 objects.
  - Marketplace apps are not affected.
  - This page says existing installs of unlisted apps "will not be impacted".
- **Japanese FAQ** (https://docs.slack.dev/ja-jp/2025-05-terms-rate-limit-update-and-faq): the same as the changelog, including that existing installs are not affected. It contains no March 2026 date.
- **Aggregated changelog** (https://api.slack.com/changelog/2026-02-real-time-search-api): the May 2025 entry says the limits apply to "existing installations of unlisted, distributed applications published outside the Marketplace on March 3, 2026." **This conflicts with the two pages above.**
- **Rate limits** (https://docs.slack.dev/apis/web-api/rate-limits): Tier 1 is 1+ per minute and Tier 3 is 50+ per minute.
- **conversations.history reference** (https://docs.slack.dev/reference/methods/conversations.history): the page still shows Tier 3 with no note about non-Marketplace apps. Scopes are `channels:history`, `groups:history`, `im:history`, `mpim:history`, for both bot and user tokens.
- **chat:write** (https://docs.slack.dev/reference/scopes/chat.write): "Send messages as your Slack app", for bot and user tokens.
- **API Terms of Service** (https://slack.com/terms-of-service/api), effective 2025-10-10:
  - Apps used outside the installing organisation may not use API Data to train an LLM.
  - They may not bulk export message or file data without an additional agreement.
  - They must minimise retention.
  - Commercial distribution means submitting to the Marketplace and agreeing to the Marketplace Agreement.
- **App approval help article** (https://slack.com/help/articles/222386767-Manage-app-approval-for-your-workspace)
  - Approval is off by default.
  - Owners can turn on "Require approved apps" → "Only allow pre-approved apps" and can appoint app managers.
  - On Enterprise orgs, approval turns on automatically if an org owner has set an app management policy.
  - The article does not say which plans include this feature.
- **Free workspace limits** (https://slack.com/help/articles/115002422943-Usage-limits-for-free-workspaces): free workspaces can add up to 10 third-party or custom apps and see 90 days of history.
- **Composio** (https://docs.composio.dev/toolkits/slack and https://docs.composio.dev/toolkits/managed-auth)
  - Composio offers managed OAuth for Slack.
  - It has a "Standard" app that Composio describes as approved by Slack, with higher rate limits but without four message triggers.
  - It also has a "Legacy" app that is not approved and has lower rate limits.

## What was attempted

Timestamps in the JSON are approximate to the minute, within the session that ended around 16:08Z.

- I fetched `https://api.slack.com/apps`. It showed "Your Apps" and the message "You'll need to sign in to your Slack account to create an application." There was no button to create an app. The investigation was **blocked**.
- I fetched `https://api.slack.com/apps?new_app=1` and got the same sign-in prompt. A stray "Success!" banner appeared, but no creation dialog was shown. **Blocked.**
- I fetched all the documentation pages listed above, and ran web searches for the rate-limit change, PKCE, app approval and free-plan limits.

## Where investigation stopped

App creation, scope setup, the distribution checklist and the Marketplace submission form all need a signed-in Slack account, so I stopped at the sign-in prompt. As a result, the exact items on the "Activate Public Distribution" checklist were not verified. In particular, I could not confirm whether the checklist includes "remove hard-coded tokens", so that claim was left out of the guide.

## Material uncertainties

1. **Do the limits apply to existing installs of unlisted apps?** The docs.slack.dev changelog and the Japanese FAQ say no. The api.slack.com aggregated changelog says yes, from 2026-03-03. The method reference shows Tier 3 with no caveat. For planning, assume the limits apply to all non-Marketplace installs.
2. **Plan availability of app approval** is not stated in the help article.
3. **Fees** for creating an app or listing on the Marketplace: none were found in the sources I consulted. This is unverified, not confirmed as zero.
4. **Composio "Standard" app**: I did not verify that it is actually Marketplace-approved and exempt from the throttle.

## Corrections to the initial hypothesis

- **Public distribution has no review.** The only gate is a self-serve checklist. Only a Marketplace listing is reviewed.
- **The main driver of difficulty is data access and terms, not installation.** The rate limits and the API Terms (May 2025, then October 2025) effectively push a commercial AI agent toward a Marketplace listing, which has a 10-install prerequisite and a published review time of up to about 10 weeks.
- **Workspace admin approval exists but is off by default.** It is a per-customer gate that each customer's admins may or may not turn on.
