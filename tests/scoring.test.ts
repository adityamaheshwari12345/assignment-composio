import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { computeDifficulty, computeEvidence, labelForScore } from "@/lib/scoring";
import { GuideDraftSchema } from "@/lib/schemas/guide";

const dims = (scores: (number | null)[]) =>
  (["prerequisites", "oauth_config", "scopes", "approval", "compliance"] as const).map((d, i) => ({
    dimension: d, score: scores[i], reason: "", sourceIds: [],
  }));

describe("difficulty", () => {
  it("computes weighted score", () => {
    expect(computeDifficulty(dims([0, 0, 0, 0, 0])).difficultyScore).toBe(0);
    expect(computeDifficulty(dims([5, 5, 5, 5, 5])).difficultyScore).toBe(100);
    // 1/5*15 + 2/5*20 + 2/5*20 + 2/5*25 + 1/5*20 = 3+8+8+10+4 = 33
    expect(computeDifficulty(dims([1, 2, 2, 2, 1]))).toMatchObject({ difficultyScore: 33, difficultyLabel: "Moderate" });
  });
  it("uses rubric boundaries", () => {
    expect(labelForScore(25)).toBe("Easy");
    expect(labelForScore(25.1)).toBe("Moderate");
    expect(labelForScore(50)).toBe("Moderate");
    expect(labelForScore(75)).toBe("Hard");
    expect(labelForScore(75.1)).toBe("Very hard");
  });
  it("never treats unknown as easy", () => {
    const r = computeDifficulty(dims([1, 1, null, 1, 1]));
    expect(r.difficultyLabel).toBe("Incomplete");
    expect(r.difficultyScore).toBeNull();
    expect(r.partialScore).toBe(16); // (15+20+25+20)/5
  });
  it("treats a missing dimension as unknown", () => {
    expect(computeDifficulty(dims([1, 1, 1, 1, 1]).slice(0, 4)).difficultyComplete).toBe(false);
  });
});

describe("evidence coverage", () => {
  it("excludes estimates and counts documented+tested", () => {
    const g = GuideDraftSchema.parse(JSON.parse(readFileSync("data/seed-guides/github.json", "utf8")));
    const { evidenceCoverage, evidenceCounts } = computeEvidence(g);
    expect(evidenceCoverage).toBeGreaterThan(0);
    expect(evidenceCoverage).toBeLessThanOrEqual(100);
    expect(Object.values(evidenceCounts).reduce((a, b) => a + b, 0)).toBeGreaterThan(5);
  });
});
