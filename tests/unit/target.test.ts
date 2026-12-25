import { describe, expect, it } from "vitest";

import { getTargetIssues, isTargetValid, targetBmi } from "@/domain/target";

describe("target weight rules", () => {
  it("requires weight loss goals to be below current weight", () => {
    expect(isTargetValid("lose_weight", 170, 70, 70)).toBe(false);
    expect(isTargetValid("lose_weight", 170, 70, 75)).toBe(false);
    expect(isTargetValid("lose_weight", 170, 70, 65)).toBe(true);
  });

  it("requires weight gain goals to be above current weight", () => {
    expect(isTargetValid("gain_weight", 170, 60, 60)).toBe(false);
    expect(isTargetValid("gain_weight", 170, 60, 55)).toBe(false);
    expect(isTargetValid("gain_weight", 170, 60, 65)).toBe(true);
  });

  it("requires maintain goals to equal current weight", () => {
    expect(isTargetValid("maintain_weight", 170, 70, 70)).toBe(true);
    expect(isTargetValid("maintain_weight", 170, 70, 69.9)).toBe(false);
  });

  it("blocks a weight-loss target BMI below 18.5", () => {
    expect(isTargetValid("lose_weight", 160, 60, 47.4)).toBe(true);
    expect(isTargetValid("lose_weight", 160, 60, 47.3)).toBe(false);
    expect(getTargetIssues("lose_weight", 160, 60, 47.3).map((issue) => issue.code)).toEqual([
      "TARGET_BMI_TOO_LOW",
    ]);
  });

  it("blocks a weight-gain target BMI above 40", () => {
    expect(isTargetValid("gain_weight", 160, 60, 102.4)).toBe(true);
    expect(isTargetValid("gain_weight", 160, 60, 102.5)).toBe(false);
    expect(getTargetIssues("gain_weight", 160, 60, 102.5).map((issue) => issue.code)).toEqual([
      "TARGET_BMI_TOO_HIGH",
    ]);
  });

  it("reports both direction and target BMI problems when both apply", () => {
    const issues = getTargetIssues("lose_weight", 160, 40, 45);
    expect(issues.map((issue) => issue.code)).toEqual(["TARGET_DIRECTION", "TARGET_BMI_TOO_LOW"]);
  });

  it("computes target BMI directly from height and target weight", () => {
    expect(targetBmi(160, 58).toNumber()).toBeCloseTo(22.65625, 5);
  });
});
