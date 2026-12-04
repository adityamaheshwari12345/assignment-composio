import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { excerptAppearsIn, registrableDomain, verifyDraft, type RegistryEntry } from "@/lib/agents/verification";
import { GuideDraftSchema, type GuideDraft } from "@/lib/schemas/guide";

const base = (): GuideDraft => GuideDraftSchema.parse(JSON.parse(readFileSync("data/seed-guides/notion.json", "utf8")));

describe("verifyDraft", () => {
  it("removes sources that were not retrieved and downgrades dependent claims", () => {
    const g = base();
    const registry: RegistryEntry[] = []; // nothing retrieved
    const r = verifyDraft(g, registry);
    expect(r.guide.sources).toHaveLength(0);
    expect(r.stats.sourcesRemoved).toBe(g.sources.length);
    const statuses = r.guide.setupSteps.map((s) => s.evidenceStatus);
    expect(statuses).not.toContain("documented");
    expect(statuses).not.toContain("tested");
    expect(r.guide.oauthConfiguration.authorizationEndpoint).toBeNull();
    expect(r.guide.managedOAuth.availability).toBe("unknown");
    expect(r.guide.corrections.length).toBeGreaterThan(0);
  });

  it("keeps retrieved official sources and re-derives source type from the domain", () => {
    const g = base();
    const registry: RegistryEntry[] = g.sources.map((s, i) => ({
      id: `R${i + 1}`, url: s.url, title: s.title, kind: "fetched", text: s.excerpt, retrievedAt: "2026-12-04",
      official: s.url.includes("notion"), composio: s.url.includes("composio.dev"),
    }));
    const r = verifyDraft(g, registry);
    expect(r.stats.sourcesRemoved).toBe(0);
    expect(r.stats.excerptsVerified).toBeGreaterThan(0);
    expect(r.guide.oauthConfiguration.authorizationEndpoint?.value).toContain("api.notion.com");
  });

  it("rejects a 'published' timeline backed only by secondary sources", () => {
    const g = base();
    g.sources = [{ id: "X1", title: "blog", url: "https://example-blog.com/post", sourceType: "official_docs", accessedAt: "2026-12-04", excerpt: "takes 2 days" }];
    g.approval.publishedTimeline = { value: "2 days", evidenceStatus: "documented", sourceIds: ["X1"] };
    const r = verifyDraft(g, [{ id: "R1", url: "https://example-blog.com/post", title: "blog", kind: "fetched", text: "it takes 2 days", retrievedAt: "", official: false, composio: false }]);
    expect(r.guide.sources[0].sourceType).toBe("secondary");
    expect(r.guide.approval.publishedTimeline).toBeNull();
  });

  it("never lets the agent claim it completed a human step", () => {
    const g = base();
    g.setupSteps[0] = { ...g.setupSteps[0], responsibleParty: "human", agentActionStatus: "completed" };
    expect(verifyDraft(g, []).guide.setupSteps[0].agentActionStatus).toBe("not_attempted");
  });
});

describe("helpers", () => {
  it("registrable domain", () => {
    expect(registrableDomain("https://developers.google.com/x")).toBe("google.com");
    expect(registrableDomain("https://www.bbc.co.uk")).toBe("bbc.co.uk");
  });
  it("excerpt matching", () => {
    expect(excerptAppearsIn("Marketplace submission or review is not required", "… Marketplace submission  or review is NOT required. …")).toBe(true);
    expect(excerptAppearsIn("Completely different sentence here", "some page text")).toBe(false);
    expect(excerptAppearsIn("anything long enough", null)).toBeNull();
  });
});
