/* Post-deployment smoke test: every guide URL, version history, research logs, security headers of the API.
 * Usage: BASE=https://<your-app> npx tsx scripts/smoke.ts */
const BASE = (process.env.BASE ?? "http://localhost:3000").replace(/\/$/, "");
let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const EXPECT: Record<string, { by: string; versions?: string[] }> = {
  github: { by: "manual_research" },
  notion: { by: "manual_research" },
  slack: { by: "manual_research" },
  gmail: { by: "manual_research" },
  asana: { by: "ai_pipeline" },
  linear: { by: "ai_pipeline", versions: ["linear-v2", "linear-v1"] },
};

(async () => {
  for (const [app, exp] of Object.entries(EXPECT)) {
    const r = await fetch(`${BASE}/api/guides/${app}`);
    const d = r.ok ? await r.json() : null;
    check(`API /api/guides/${app}`, r.status === 200 && d?.guide?.generatedBy === exp.by, `${r.status} ${d?.slug ?? ""} ${d?.guide?.generatedBy ?? ""}`);
    if (exp.versions) check(`${app} version history`, JSON.stringify(d?.versions?.map((v: { slug: string }) => v.slug)) === JSON.stringify(exp.versions));
    const page = await fetch(`${BASE}/guides/${app}`);
    const html = await page.text();
    check(`page /guides/${app}`, page.status === 200 && html.includes("OAuth guide"), String(page.status));
    if (d?.runId) {
      const ev = await (await fetch(`${BASE}/api/research/${d.runId}/events`)).json();
      check(`${app} research log`, (ev.events?.length ?? 0) > 20, `${ev.events?.length} events`);
    }
  }
  const v1 = await (await fetch(`${BASE}/api/guides/linear-v1`)).json();
  check("old version stays valid and points to latest", v1?.slug === "linear-v1" && v1?.latestSlug === "linear-v2");
  check("unknown guide → 404 (API)", (await fetch(`${BASE}/api/guides/does-not-exist-xyz`)).status === 404);
  const unsafe = await fetch(`${BASE}/api/research`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "http://169.254.169.254/latest" }) });
  check("private URL rejected", unsafe.status === 400);
  const apps = await (await fetch(`${BASE}/api/apps`)).json();
  check("directory lists 6+ apps", (apps.apps?.length ?? apps.length ?? 0) >= 6, String(apps.apps?.length ?? apps.length));
  const health = await fetch(`${BASE}/api/health`).then((r) => r.json()).catch(() => null);
  check("health endpoint reports database connected", health?.database === "connected", JSON.stringify(health));
  check("live research configured (ANTHROPIC_API_KEY set)", health?.liveResearch === "available", health?.liveResearch ?? "no response");
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})();
