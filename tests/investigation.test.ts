import { describe, expect, it } from "vitest";
import { classifyProbe } from "@/lib/agents/investigation";
import type { ProbeResult } from "@/lib/security/safe-fetch";

const probe = (over: Partial<ProbeResult>): ProbeResult => ({
  requestedUrl: "https://example.com/x", finalUrl: "https://example.com/x", status: 200, redirects: [],
  title: "Example", loginWall: false, hasPasswordField: false, textSample: "", textLength: 5000, ...over,
});
const ts = "2026-12-04T00:00:00.000Z";

describe("classifyProbe", () => {
  it("marks a rendered public page as success", () => {
    expect(classifyProbe("docs", "https://example.com/x", probe({}), ts).status).toBe("success");
  });
  it("never calls a blank client-rendered shell accessible (Linear 'Loading…' case)", () => {
    const r = classifyProbe("app registration page", "https://linear.app/settings/api/applications/new", probe({ title: "Linear", textLength: 17 }), ts);
    expect(r.status).toBe("failed");
    expect(r.observation).toMatch(/client-side/);
    expect(r.observation).not.toMatch(/Publicly accessible/);
  });
  it("login wall wins over status 200", () => {
    expect(classifyProbe("x", "https://example.com/x", probe({ loginWall: true, textLength: 10 }), ts).status).toBe("blocked");
  });
  it("401/403 is blocked, 404 is failed", () => {
    expect(classifyProbe("x", "https://e.com", probe({ status: 403 }), ts).status).toBe("blocked");
    expect(classifyProbe("x", "https://e.com", probe({ status: 404 }), ts).status).toBe("failed");
  });
});
