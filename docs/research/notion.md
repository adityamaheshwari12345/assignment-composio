# Notion — OAuth research notes

Researched 2026-12-04 (manual research, WebFetch/WebSearch only). Guide: `data/seed-guides/notion.json`.

## Official sources consulted

| ID | URL | What it says (relevant) |
|----|-----|-------------------------|
| S1 | https://developers.notion.com/docs/authorization | Authorize `https://api.notion.com/v1/oauth/authorize` (`client_id`, `redirect_uri`, `response_type=code`, `owner=user`, optional `state`). Token `https://api.notion.com/v1/oauth/token`, "authorized using HTTP Basic Authentication" (base64 `CLIENT_ID:CLIENT_SECRET`). Response includes `access_token`, `refresh_token`, `bot_id`. Refresh "will generate a new access token and a new refresh token". Page picker shows only pages where the user has full access, and parent access includes child pages. If the flow is not completed after "Allow access", the connection gets no access. "Marketplace submission or review is not required." Installation scope is "Any workspace" (public) or selected workspaces (scoped) and "can't be changed after creation". Internal connections: "You are required to be a workspace owner to create a connection." PATs act as their creator with no page picker. |
| S2 | https://developers.notion.com/reference/capabilities | Content: Read/Update/Insert. Comments: Read/Insert. Agent: "View sessions and interact with agents", "Edit selected agents". User info: none / without email / with email. Public-connection users must re-authenticate when capabilities change. Notion says fewer capabilities make admin installation more likely. |
| S3 | https://developers.notion.com/guides/connections-and-tokens/public-integrations/overview | Create in the Developer portal: name, OAuth, redirect URIs, installation scope "Any workspace". Capabilities and client ID/secret are on the Configuration tab. The current workspace becomes the fixed development workspace. "Public connections must undergo a Notion security review before being listed on the Marketplace." "You can create and use a public connection without listing it." No company name, privacy policy, terms or support email fields are mentioned. No plan requirement is mentioned. |
| S4 | https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing | Only "Any workspace" connections can be listed. Listing needs a name and description, category and tags, images and logo, and the linked connection. The submitter must be a connection owner and an owner or admin of the Marketplace profile. Notion reviews every submission: "expect to hear back… within 5-10 business days via email". Rejection reasons: brand/trademark, quality, unmet baseline criteria. |
| S5 | https://developers.notion.com/reference/request-limits | Business and Enterprise plans: 600 req/min. Other plans: 180 req/min. Data source queries: about 3 req/s. An unpublished per-workspace limit is shared across connections. Over-limit requests get 429 `rate_limited` with Retry-After. Don't retry `public_api_request_blocked`. Treat 529 like 429. |
| S6 | https://www.notion.com/help/enterprise-connection-settings | Enterprise access policy options: No restrictions / Workspace approved or Notion verified / Workspace approved only. Owners can also allow or block individual connections. "Business workspaces cannot restrict connection access through these controls." Creation permissions for internal connections, PATs and custom MCP servers (Business and Enterprise): Any member / Owners only / Owners and selected groups. |
| S7 | https://www.notion.com/help/add-and-manage-integrations-with-the-api | Members and owners can add connections. Pages are shared through ••• > Connections. Enterprise owners can limit which pages a connection can access. |
| S8 | https://developers.notion.com/guides/connections-and-tokens/token-rotation | Store `expires_in` because expired tokens return 401. Internal tokens can expire after 7d, 30d, 90d, 180d or 1y, or never ("No expiration", the default). |
| S9 | https://developers.notion.com/reference/refresh-a-token | POST /v1/oauth/token with basicAuth and `grant_type=refresh_token`. `token_type` is `bearer`. The refresh response has no `expires_in`. `Notion-Version` is 2026-03-11 or 2026-12-01. |
| S10 | https://developers.notion.com/reference/create-a-token | Grant types: authorization_code, refresh_token, and token-exchange. `expires_in` appears only in the token-exchange response. No PKCE or `code_verifier`. |
| S11 | https://docs.composio.dev/toolkits/managed-auth | Notion (`NOTION`) is under "Composio-managed OAuth available". `NOTION_MCP` is bring-your-own OAuth app. |
| S12 | https://docs.composio.dev/toolkits/notion | Auth schemes OAUTH2 and API_KEY. "Composio-managed OAuth available?" Yes. |

The legacy URL https://developers.notion.com/docs/publishing-integrations-to-notions-integration-gallery now serves the same Marketplace listing content as S4.

## What was attempted (registration/console)

- WebFetch https://www.notion.so/my-integrations returned a **307 redirect** (via `www.notion.so/developers/connections`) to `https://app.notion.com/developers/connections?__dm_a=1`.
- WebFetch of that target returned a page titled only "Notion" with no content. It is a client-rendered app shell that needs a signed-in session. The test stopped here, and creating the connection is **blocked on developer login**.
- The first fetch of `reference/create-a-token` timed out. The retry succeeded.
- I did not create a connection, run an OAuth flow, or call the API.

## Where the investigation stopped and why

- I could not see the live Developer portal form because it requires login. The exact fields that must be filled when creating a public connection (for example any privacy policy or website field) have not been checked.
- I did not test token lifetime or refresh-token reuse because there was no account.

## Material uncertainties

1. **OAuth access token expiry.** The authorization_code and refresh response schemas have no `expires_in`, and no lifetime is stated anywhere. S8 says to store `expires_in` when it is returned. A WebSearch summary mentioned a changelog note that Notion *MCP* tokens last about 8h. I did not fetch that note and it may not apply to REST OAuth, so it is not used in the guide.
2. **Refresh token rotation semantics.** A new refresh token is issued, but the docs do not say explicitly whether the old one is revoked.
3. **PKCE.** Not documented.
4. **Security review vs listing review.** S3 calls it a "security review". S4 only says the Notion team reviews every submission. Either way it applies only to Marketplace listing.
5. **Developer-side cost or plan.** None found in the fetched docs. Rate limits depend on the *customer's* plan.
6. **Who can create a public OAuth connection.** S3 states no role requirement. S1 requires workspace owner for internal connections. S6 lets owners restrict creation of internal connections and PATs, but does not mention public OAuth connections.

## Initial hypothesis vs final finding

**Initial hypothesis:** Moderate difficulty, driven by integration capabilities and content permissions.

**Final finding:** The hypothesis **largely held on the "content permissions" axis**. The page-picker model is the main product gotcha: agents only see the pages each user selects, and Enterprise admins can block connections or limit page access. It was **too pessimistic on process**. No Notion review is needed to use OAuth ("Marketplace submission or review is not required"), and the OAuth setup itself is standard. The guide's sub-scores (prereq 1, oauth_config 2, scopes 2, approval 1, compliance 1) put it at the Easy-to-moderate boundary. The app computes the final label.

Genuine corrections to what I expected going in:
- **Public-integration requirements.** I expected the older requirement set (company name, website, privacy policy, terms, support email) to make an integration public. Current docs (S3) list only name, OAuth method, redirect URIs and installation scope ("Any workspace"). The older fields are not mentioned. Whether the live form still asks for any of them is unverified.
- **Terminology and model changed.** "Integrations" are now "connections", managed in a Developer portal at app.notion.com. There are three credential types: internal tokens, PATs, and OAuth. OAuth connections have an **immutable installation scope**, either selected workspaces or "Any workspace".
- **New capability group.** Agent capabilities now exist alongside content, comment and user-info capabilities.
- **Enterprise admin controls confirmed.** These are Enterprise-only. Business workspaces cannot restrict connection access (S6).
- **Composio.** Managed OAuth is confirmed available for Notion (S11, S12).
