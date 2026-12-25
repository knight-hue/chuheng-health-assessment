import { describe, expect, it } from "vitest";

import { buildResultView, type ResultSource } from "@/domain/result-view";

const source: ResultSource = {
  gender: "female",
  targetWeightKg: 58,
  computedAt: "2026-12-25T10:00:00.000Z",
  bmi: 23.88,
  bmiCategory: "normal",
  bmrKcal: 1370,
  tdeeKcal: 2120,
  dailyCalorieTarget: 1700,
  targetDate: "2027-05-07",
  estimatedWeeks: 19,
  weeklyRateKg: 0.38,
  projection: [{ week: 0, date: "2026-12-25", weightKg: 65, bmi: 23.88 }],
  planFlags: [],
  algorithmVersion: "2026.1",
};

function collectKeys(value: unknown, keys: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, keys);
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      keys.push(key);
      collectKeys(child, keys);
    }
  }
  return keys;
}

describe("result access tiers", () => {
  it("returns only the preview payload and never the protected fields to a non-member", () => {
    const view = buildResultView(source, false);

    expect(view.tier).toBe("preview");
    expect(view.summary).toEqual({
      bmi: 23.88,
      bmiCategory: "normal",
      dailyCalorieRangeKcal: { min: 1600, max: 1800 },
    });
    expect("details" in view).toBe(false);
    expect("paywall" in view).toBe(true);

    const keys = collectKeys(view, []);
    expect(keys).not.toContain("details");
    expect(keys).not.toContain("targetDate");
    expect(keys).not.toContain("projection");
    expect(keys).not.toContain("dailyCalorieTargetKcal");
    expect(keys).not.toContain("bmrKcal");
    expect(keys).not.toContain("tdeeKcal");
    expect(keys).not.toContain("weeklyRateKg");

    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("2027-05-07");
    expect(serialized).not.toContain("1650");
    expect(serialized).not.toContain('"projection"');
  });

  it("returns complete details to a member", () => {
    const view = buildResultView(source, true);

    expect(view.tier).toBe("premium");
    if (view.tier !== "premium") throw new Error("Expected premium view");
    expect(view.details).toEqual({
      dailyCalorieTargetKcal: 1700,
      bmrKcal: 1370,
      tdeeKcal: 2120,
      targetWeightKg: 58,
      targetDate: "2027-05-07",
      estimatedWeeks: 19,
      weeklyRateKg: 0.38,
      planFlags: [],
      projection: source.projection,
      algorithmVersion: "2026.1",
    });
    expect("paywall" in view).toBe(false);
  });

  it("returns a null preview range when no safe calorie plan exists", () => {
    const view = buildResultView(
      {
        ...source,
        dailyCalorieTarget: null,
        targetDate: null,
        estimatedWeeks: null,
        weeklyRateKg: null,
        projection: [],
        planFlags: ["REQUIRES_PROFESSIONAL_REVIEW"],
      },
      false,
    );
    expect(view.summary.dailyCalorieRangeKcal).toBeNull();
    expect("details" in view).toBe(false);
  });
});
