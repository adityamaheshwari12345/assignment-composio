import { describe, expect, it } from "vitest";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { DRAFT_PARTS, DraftWireSchema, fromWire } from "@/lib/agents/draft-wire";
import { DiscoverySchema } from "@/lib/agents/discovery";
import { GuideDraftSchema } from "@/lib/schemas/guide";
import { readFileSync } from "node:fs";

/** The structured-outputs API rejects schemas with more than 16 union/nullable parameters (found in a live run). */
function unionCount(schema: unknown) {
  let n = 0;
  const walk = (x: unknown) => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== "object") return;
    const o = x as Record<string, unknown>;
    if (o.anyOf || Array.isArray(o.type)) n++;
    Object.values(o).forEach(walk);
  };
  walk(schema);
  return n;
}
const jsonSchema = (s: Parameters<typeof betaZodOutputFormat>[0]) => (betaZodOutputFormat(s) as unknown as { schema: unknown }).schema;

describe("structured output schema limits", () => {
  it("drafting schema stays within 16 union parameters", () => {
    expect(unionCount(jsonSchema(DraftWireSchema))).toBeLessThanOrEqual(16);
  });
  it.each(Object.keys(DRAFT_PARTS) as (keyof typeof DRAFT_PARTS)[])("drafting part %s stays within 16 union parameters", (k) => {
    expect(unionCount(jsonSchema(DRAFT_PARTS[k].schema))).toBeLessThanOrEqual(16);
  });
  it("discovery schema stays within 16 union parameters", () => {
    expect(unionCount(jsonSchema(DiscoverySchema))).toBeLessThanOrEqual(16);
  });
  it("wire format round-trips to a valid GuideDraft", () => {
    const seed = GuideDraftSchema.parse(JSON.parse(readFileSync("data/seed-guides/github.json", "utf8")));
    const wire = DraftWireSchema.parse({
      ...seed,
      app: { ...seed.app, website: seed.app.website ?? "", developerPortal: "" },
      prerequisites: seed.prerequisites.map((p) => ({ ...p, condition: p.condition ?? "" })),
      setupSteps: seed.setupSteps.map((s) => ({ ...s, agentActionNote: s.agentActionNote ?? "" })),
      oauthConfiguration: { ...seed.oauthConfiguration, scopes: seed.oauthConfiguration.scopes.map((s) => ({ ...s, approvalImpact: s.approvalImpact ?? "" })) },
    });
    const back = GuideDraftSchema.parse(fromWire(wire));
    expect(back.app.developerPortal).toBeNull();
    expect(back.investigationResults).toEqual([]);
  });
});
