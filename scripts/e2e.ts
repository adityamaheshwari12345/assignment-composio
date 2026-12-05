/* End-to-end checks against a running server. Usage: BASE=http://localhost:3100 npx tsx scripts/e2e.ts */
import { chromium, type Page } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:3100";
let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page: Page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 1. Search for a seeded application
  await page.goto(BASE + "/");
  await page.getByLabel("Application name or website").fill("Gmail");
  await page.getByRole("button", { name: /Get guide/ }).click();
  await page.waitForURL(/\/guides\/gmail/);
  check("search seeded app opens its guide", page.url().includes("/guides/gmail"), page.url());

  // 2. Guide renders key sections; difficulty and separate timelines visible above the fold
  await page.getByText("Time to first test connection", { exact: true }).first().waitFor({ state: "visible" });
  for (const t of ["Active setup effort", "External approval wait", "Time to production", "Why it's very hard"]) {
    check(`guide shows "${t}"`, await page.getByText(t, { exact: false }).first().isVisible());
  }
  check("restricted scope row present", (await page.locator("text=gmail.readonly").count()) > 0);

  // 3. Official source links are real http(s) links
  const hrefs = await page.locator('[id^="source-"] a[href^="http"]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  check("source links rendered", hrefs.length >= 10, `${hrefs.length} links`);
  const sample = hrefs.slice(0, 4);
  for (const h of sample) {
    const r = await fetch(h, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 OAuthNavigator-e2e" } }).catch(() => null);
    check(`official source reachable: ${h}`, !!r && r.status < 400, String(r?.status));
  }

  // 4. Checklist persists across reload
  const boxes = page.getByRole("checkbox");
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await page.reload();
  await page.waitForSelector("text=2 of");
  check("checklist progress persists after refresh", await page.getByText(/2 of \d+ steps complete/).isVisible());

  // 5. Copy shareable URL
  await page.getByRole("button", { name: "Copy link" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  check("copy link yields guide URL", /\/guides\/gmail/.test(copied), copied);

  // 6. Copy as Markdown
  await page.getByRole("button", { name: "Copy Markdown" }).click();
  const md = await page.evaluate(() => navigator.clipboard.readText());
  check("markdown export has summary + sources", md.includes("## Quick decision summary") && md.includes("## Sources"), `${md.length} chars`);

  // 7. Shared URL opens in a fresh browser session (no localStorage, no cookies)
  const fresh = await browser.newContext();
  const fp = await fresh.newPage();
  const resp = await fp.goto(copied);
  await fp.waitForSelector("h1");
  check("shared guide opens in fresh session", resp?.status() === 200 && (await fp.locator("h1").innerText()).includes("Gmail"));
  check("fresh session has clean checklist", await fp.getByText(/0 of \d+ steps complete/).isVisible());
  await fresh.close();

  // 8. Versioned slug is permanent; unknown slug 404s
  // With streaming (PPR) the HTML status is sent before notFound() resolves, so assert content; the JSON API returns a real 404.
  await page.goto(BASE + "/guides/does-not-exist");
  check("unknown guide renders not-found page", (await page.locator("h1").innerText()) === "Not found");
  const api404 = await fetch(BASE + "/api/guides/does-not-exist");
  check("unknown guide API returns 404", api404.status === 404);

  // 9. Directory filters
  await page.goto(BASE + "/apps?difficulty=Hard");
  await page.waitForSelector('h1:has-text("applications")');
  const cards = await page.locator('a[href^="/guides/"]').allInnerTexts();
  check("difficulty filter (Hard) shows Slack only", cards.length === 1 && cards[0].includes("Slack"), cards.map((c) => c.split("\n")[0]).join(","));

  // 10. A previously researched app is served from its persisted guide — no new (paid) research run.
  //     If no AI-generated guide exists yet, the environment decides: live research starts, or an explicit
  //     credential error is shown when ANTHROPIC_API_KEY is missing (never a fake guide).
  const hasAsana = (await fetch(BASE + "/api/guides/asana")).status === 200;
  await page.goto(BASE + "/");
  await page.getByLabel("Application name or website").fill("Asana");
  await page.getByRole("button", { name: /Get guide/ }).click();
  if (hasAsana) {
    await page.waitForURL(/\/guides\/asana/, { timeout: 15_000 }).catch(() => {});
    check("researched app reuses its persisted guide (no new run)", /\/guides\/asana/.test(page.url()), page.url());
  } else {
    const alert = page.locator("p[role=alert]");
    await alert.waitFor({ timeout: 10_000 }).catch(() => {});
    const alertText = (await alert.innerText().catch(() => "")) || "";
    const live = page.url().includes("/research/");
    check("unfamiliar app: starts live research OR shows explicit credential error", live || /ANTHROPIC_API_KEY/.test(alertText), live ? page.url() : alertText);
  }
  await page.goto(BASE + "/");

  // 11. Unsafe URL rejected
  await page.getByLabel("Application name or website").fill("http://127.0.0.1/admin");
  await page.getByRole("button", { name: /Get guide/ }).click();
  await page.locator("p[role=alert]").waitFor();
  check("private URL rejected", /Private network/.test(await page.locator("p[role=alert]").innerText()));

  check("no uncaught page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})();
