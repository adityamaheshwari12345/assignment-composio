# GitHub OAuth research notes

Researched 2026-12-04 (manual research). Context: an AI agent acting on behalf of multiple external users (multi-tenant SaaS), public distribution.
Guide: `data/seed-guides/github.json`

## Official sources consulted

| ID | URL | What it says (relevant) |
|----|-----|-------------------------|
| S1 | https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps | Authorization: `GET https://github.com/login/oauth/authorize`. Token and refresh: `POST https://github.com/login/oauth/access_token`. Device flow: `POST https://github.com/login/device/code`. PKCE is "Strongly recommended", S256 only. Implicit grant is not supported. With `offline_access`, the app gets an expiring 8h token and a 6-month refresh token. "a limit of ten tokens that are issued per user/application/scope combination, and a rate limit of ten tokens created per hour". Wildcard callback matching can be toggled per URL, and "Apps that had a single callback URL enabled prior to August 3, 2026 have wildcard matching enabled". From 2027-02-01, redirect URLs with fragments are rejected. Loopback port does not need to match. |
| S2 | https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app | Same endpoints. `expires_in` "will always be 28800 (8 hours)". "The refresh token expires after 6 months." PKCE uses S256. Device flow must be enabled in app settings. |
| S3 | https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/differences-between-github-apps-and-oauth-apps | "In general, GitHub Apps are preferred over OAuth apps." GitHub Apps use fine-grained permissions, and "OAuth apps can't use granular permissions". GitHub Apps "aren't subject to organization application policies". Installation tokens last 1 hour. |
| S4 | https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps | Scope strings: `repo`, `public_repo`, `read:user`, `user:email`, `user`, `read:org`, `workflow`, `gist`, `notifications`, `delete_repo`. `repo` grants full access to all public and private repos. |
| S5 | https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions | "When you create a new organization, OAuth app access restrictions are enabled by default." Members can request owner approval. |
| S6 | https://docs.github.com/en/apps/github-marketplace/github-marketplace-overview/about-github-marketplace-for-apps | Marketplace publishing is optional. Paid plans require an org-owned app plus publisher verification and financial onboarding. No review timeline is given. |
| S7 | https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api | User tokens (OAuth App and GitHub App) share the user's 5,000/hr. Installation tokens start at 5,000/hr and scale to 12,500 max (15,000 on Enterprise Cloud). Unauthenticated: 60/hr. |
| S8 | https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app | Registration path and fields. Up to 10 callback URLs. "Expire user access tokens" is enabled by default. Max 100 OAuth apps per user/org. |
| S9 | https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app | Up to 10 callback URLs. Expiring user tokens are "strongly recommend[ed]". Install target is "Only on this account" or "Any account". Max 100 GitHub Apps per account. |
| S10 | https://docs.github.com/en/apps/using-github-apps/installing-a-github-app-from-a-third-party | Only org owners can install on an org; app managers cannot. Repo admins can install under conditions. A non-owner's attempt notifies the owner. |
| S11 | https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-with-a-github-app-on-behalf-of-a-user | A user token reaches only resources the user can access, that the app has permission for, and that sit in accounts where the app is installed. Authorization does not require installation. |
| S12 | https://docs.composio.dev/toolkits/managed-auth | GitHub (`GITHUB`) is listed under "Composio-managed OAuth available". |
| S13 | https://docs.composio.dev/toolkits/github | Auth is OAUTH2. "Composio-managed OAuth available? Yes". Default scopes: repo, user, gist, notifications, project, workflow, codespace. You can bring your own OAuth App or GitHub App credentials. |

## What I actually attempted

All attempts used WebFetch on 2026-12-04 between about 15:58 and 16:07 UTC. Timestamps in the JSON are approximate to the minute.

- Fetched S1 through S13 above. All succeeded. For S13, only the first 100k characters of a ~1.9M-character page were read.
- `https://github.com/settings/applications/new` (OAuth App registration): **blocked**. It returned the "Sign in to GitHub · GitHub" page with username/password and passkey options.
- `https://github.com/settings/apps/new` (GitHub App registration): **blocked**. It returned the same sign-in page.
- No WebSearch was needed, because the official pages were reachable directly.

## Where investigation stopped and why

Both registration entry points sit behind GitHub login, so nothing past the sign-in page was observed. I did not view or fill the registration form, did not generate a client secret, and did not run a token exchange. Those steps are marked `attempted_blocked` or `not_attempted` in the guide. Org-approval and installation behavior comes from the docs only and was not tested.

## Material uncertainties

1. **OAuth App default token expiry is inconsistent across docs.** S8 says "Expire user access tokens" is enabled by default at registration. S3 still says OAuth tokens are long-lived by default. Older apps probably differ. To resolve, register a test app and inspect the token response.
2. **Wildcard callback matching.** Apps that had a single callback URL before 2026-08-03 have wildcard matching on. I did not fully read the exact matching semantics.
3. **Costs.** No registration fee appears in the docs I read, but I did not fetch a pricing page. This is marked unverified.
4. **Marketplace.** No review timeline is published, and the requirements for free listings were not read in detail.
5. **Composio.** I did not confirm whether the managed connection is an OAuth App or a GitHub App, or which consent-screen branding it shows.

## Corrections to the initial hypothesis or research prompts

- The prompt suggested OAuth Apps allow a "single callback URL?". The current docs (S8, S1) say OAuth Apps allow **up to 10 callback URLs**, the same as GitHub Apps, with per-URL wildcard matching.
- OAuth App tokens are not necessarily non-expiring. Expiring tokens with refresh are now on by default at registration (S8), and `offline_access` yields refresh tokens (S1). See uncertainty 1.
- Recent and upcoming changes worth flagging: fragment redirect URLs are rejected from 2027-02-01, and wildcard matching is enabled by default for apps with a pre-2026-08-03 single callback URL.

## Initial hypothesis vs final finding

**Hypothesis:** Easy, standard OAuth app registration.

**Finding:** The hypothesis **largely holds**. Registration is self-serve, GitHub does no provider review, endpoints are standard, and PKCE is supported. A test connection takes under an hour. Two nuances matter for planning:

1. **App type.** GitHub recommends **GitHub Apps** over OAuth Apps (S3). For a multi-tenant agent, a GitHub App gives fine-grained permissions, per-installation repository selection, and exemption from org OAuth app policies. An OAuth App's `repo` scope is all-or-nothing.
2. **Approval is per customer org, not from GitHub.** New orgs have OAuth app access restrictions on by default (S5). GitHub Apps must be installed by an org owner to reach org resources (S10, S11). Personal-account use needs no approval at all. Marketplace review is optional (S6).

**Rubric scores:** prerequisites 1, oauth_config 2, scopes 2, approval 2, compliance 1. These put the guide in the Easy-to-Moderate range, depending on how the computed thresholds fall.
