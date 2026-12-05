import { describe, expect, it } from "vitest";
import {
  bundledFindExistingGuide,
  bundledGetEvents,
  bundledGetGuideBySlug,
  bundledGetRun,
  bundledListApps,
  bundledRecentGuides,
  bundledRecentRuns,
} from "@/lib/db/bundled";
import { DatabaseNotConfiguredError, isDatabaseUnavailable } from "@/lib/db";

describe("bundled guides (offline mode)", () => {
  it("lists all six apps with provenance", () => {
    const apps = bundledListApps();
    expect(apps.map((a) => a.appSlug).sort()).toEqual(["asana", "github", "gmail", "linear", "notion", "slack"]);
    expect(apps.find((a) => a.appSlug === "linear")!.guideSlug).toBe("linear-v2");
    expect(apps.filter((a) => a.generatedBy === "ai_pipeline").length).toBe(2);
  });

  it("resolves app slugs and versioned slugs like the database", () => {
    expect(bundledGetGuideBySlug("gmail")!.slug).toMatch(/^gmail(-[0-9a-f]{6})?-v1$/);
    const v1 = bundledGetGuideBySlug("linear-v1")!;
    expect(v1.isLatest).toBe(false);
    expect(v1.latestSlug).toBe("linear-v2");
    expect(v1.versions.map((v) => v.version)).toEqual([2, 1]);
    expect(bundledGetGuideBySlug("nope")).toBeNull();
  });

  it("keeps research logs for AI-generated guides", () => {
    const g = bundledGetGuideBySlug("asana-v1")!;
    expect(g.runId).toBeTruthy();
    expect(bundledGetRun(g.runId!)!.status).toBe("completed");
    const events = bundledGetEvents(g.runId!);
    expect(events.length).toBeGreaterThan(5);
    expect(bundledGetEvents(g.runId!, events.length)).toEqual([]);
    expect(bundledRecentRuns(10).length).toBe(3);
  });

  it("finds existing guides and recent guides", () => {
    expect(bundledFindExistingGuide("asana", "public", [])).toBe("asana-v1");
    expect(bundledFindExistingGuide("calendly", "public", [])).toBeNull();
    expect(bundledRecentGuides(6).length).toBe(6);
  });
});

describe("isDatabaseUnavailable", () => {
  it("classifies connection failures but not query bugs", () => {
    expect(isDatabaseUnavailable(new DatabaseNotConfiguredError())).toBe(true);
    expect(isDatabaseUnavailable(Object.assign(new Error("x"), { code: "ECONNREFUSED" }))).toBe(true);
    expect(isDatabaseUnavailable(new AggregateError([Object.assign(new Error("x"), { code: "ECONNREFUSED" })]))).toBe(true);
    expect(isDatabaseUnavailable(new Error("timeout expired"))).toBe(true);
    expect(isDatabaseUnavailable(Object.assign(new Error("syntax"), { code: "42601" }))).toBe(false);
  });
});
