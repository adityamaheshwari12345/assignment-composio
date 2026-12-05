import { describe, expect, it } from "vitest";
import { formatRange } from "@/lib/format";

describe("formatRange", () => {
  it("formats bounded and open ranges without false precision", () => {
    expect(formatRange({ min: 1, max: 5, unit: "hours" })).toBe("1–5 hours");
    expect(formatRange({ min: 1, max: 1, unit: "days" })).toBe("1 day");
    expect(formatRange({ min: null, max: 10, unit: "days" })).toBe("up to 10 days");
    expect(formatRange({ min: 2, max: null, unit: "weeks" })).toBe("2+ weeks (upper bound unknown)");
    expect(formatRange({ min: 0, max: null, unit: "days" })).toBe("Unknown");
    expect(formatRange({ min: null, max: null, unit: "days" })).toBe("Unknown");
  });
});
