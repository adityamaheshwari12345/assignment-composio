/* Capture screenshots of the running app. Usage: BASE=http://localhost:3000 npx tsx scripts/screenshots.ts [paths...] */
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:3000";
const pages = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["/", "/apps", "/guides/gmail", "/guides/github", "/methodology"];

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()}: console ${m.text()}`));
  for (const p of pages) {
    await page.goto(BASE + p, { waitUntil: "networkidle" });
    const name = p === "/" ? "home" : p.replace(/^\//, "").replace(/[/#?=&]/g, "-");
    const hash = p.split("#")[1];
    if (hash) {
      // Sections stream in after navigation, so capture the section element itself.
      const el = page.locator(`#${hash}`);
      await el.waitFor();
      await el.screenshot({ path: `docs/screenshots/${name}.png` });
    } else {
      await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage: process.env.FULL === "1" });
    }
    console.log("shot", name);
  }
  // Mobile check
  const m = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mp = await m.newPage();
  await mp.goto(BASE + "/guides/gmail", { waitUntil: "networkidle" });
  await mp.screenshot({ path: "docs/screenshots/mobile-guide.png" });
  console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no page errors");
  await browser.close();
})();
