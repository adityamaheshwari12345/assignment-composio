/* Local Playwright investigation of provider registration entry points (read-only).
 * Opens each public URL in headless Chromium, records the final URL, title, and whether a sign-in wall appears.
 * Never types credentials, submits forms, or clicks through consent. Results -> data/investigations/<app>.json
 * Usage: npx tsx scripts/investigate.ts [app...] */
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const TARGETS: Record<string, { label: string; url: string }[]> = {
  github: [
    { label: "OAuth App registration page", url: "https://github.com/settings/applications/new" },
    { label: "GitHub App registration page", url: "https://github.com/settings/apps/new" },
    { label: "Creating an OAuth app (docs)", url: "https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app" },
  ],
  notion: [
    { label: "Integration / connection dashboard", url: "https://www.notion.so/my-integrations" },
    { label: "Authorization docs", url: "https://developers.notion.com/docs/authorization" },
  ],
  slack: [
    { label: "Create a Slack app", url: "https://api.slack.com/apps?new_app=1" },
    { label: "Installing with OAuth (docs)", url: "https://docs.slack.dev/authentication/installing-with-oauth" },
  ],
  gmail: [
    { label: "Google Auth Platform overview (consent screen)", url: "https://console.cloud.google.com/auth/overview" },
    { label: "Google Cloud credentials page", url: "https://console.cloud.google.com/apis/credentials" },
    { label: "Gmail API scopes (docs)", url: "https://developers.google.com/workspace/gmail/api/auth/scopes" },
  ],
};

const LOGIN_URL = /(\/login|\/signin|\/sign-in|\/session|accounts\.google\.com|ServiceLogin|identifier)/i;

(async () => {
  const apps = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(TARGETS);
  const browser = await chromium.launch();
  for (const app of apps) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const results = [];
    for (const [i, t] of TARGETS[app].entries()) {
      const timestamp = new Date().toISOString();
      try {
        const resp = await page.goto(t.url, { waitUntil: "domcontentloaded", timeout: 30_000 });
        // SPAs (e.g. Notion) render client-side: wait for the network to settle, then a grace period.
        await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
        await page.waitForTimeout(4000);
        const finalUrl = page.url();
        const title = await page.title();
        const pw = await page.locator('input[type="password"]').count();
        const emailField = await page.locator('input[type="email"], input[name="identifier"], input[name="login"]').count();
        const bodyText = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 400);
        const blankSpa = bodyText.trim().length < 20;
        const loginWall = LOGIN_URL.test(new URL(finalUrl).pathname + new URL(finalUrl).host) || pw > 0 || /sign in to|log in to|you.ll need to sign in/i.test(bodyText);
        const shot = `docs/research/screenshots/${app}-${i + 1}.png`;
        await page.screenshot({ path: shot });
        results.push({
          action: `Open ${t.label}`,
          url: t.url,
          method: "playwright",
          status: loginWall ? "blocked" : blankSpa ? "failed" : resp && resp.ok() ? "success" : "failed",
          observation: `HTTP ${resp?.status() ?? "?"}; final URL ${finalUrl}; title "${title}". ${loginWall ? `Sign-in wall (password field: ${pw > 0}, email/login field: ${emailField > 0}). Agent stopped — no credentials entered.` : blankSpa ? "Page rendered no readable content for an anonymous browser (client-side app; likely requires a signed-in session)." : "Publicly readable."} Screenshot: ${shot}`,
          humanAction: loginWall ? "Sign in with your own developer account to continue." : null,
          timestamp,
          _text: bodyText,
        });
        console.log(app, loginWall ? "BLOCKED" : "OK", t.url, "->", finalUrl);
      } catch (e) {
        results.push({ action: `Open ${t.label}`, url: t.url, method: "playwright", status: "failed", observation: `Navigation failed: ${(e as Error).message.split("\n")[0]}`, humanAction: null, timestamp });
        console.log(app, "FAILED", t.url, (e as Error).message.split("\n")[0]);
      }
    }
    writeFileSync(`data/investigations/${app}.json`, JSON.stringify({ app, ranAt: new Date().toISOString(), results }, null, 2));
    await ctx.close();
  }
  await browser.close();
})();
