import { describe, expect, it } from "vitest";

import {
  activityFactor,
  addDaysToDate,
  calculateHealthPlan,
  calorieFloorKcal,
  classifyBmi,
  previewCalorieRange,
  sexCalorieFloor,
} from "@/domain/algorithm";
import type { AssessmentAnswers } from "@/domain/types";
import { SAMPLE_ANSWERS } from "../helpers/fixtures";

const AS_OF = "2026-12-25";

describe("health assessment algorithm", () => {
  it("calculates the hand-verified female weight-loss fixture", () => {
    const result = calculateHealthPlan(SAMPLE_ANSWERS, AS_OF);

    expect(result).toMatchObject({
      bmi: 23.88,
      bmiCategory: "normal",
      bmrKcal: 1370,
      tdeeKcal: 2120,
      dailyCalorieTarget: 1700,
      targetDate: "2027-05-07",
      estimatedWeeks: 19,
      weeklyRateKg: 0.38,
      planFlags: [],
      algorithmVersion: "2026.1",
    });
    expect(result.projection).toHaveLength(13);
    expect(result.projection[0]).toEqual({
      week: 0,
      date: "2026-12-25",
      weightKg: 65,
      bmi: 23.88,
    });
    expect(result.projection[12]).toMatchObject({
      week: 12,
      date: "2027-03-19",
      weightKg: 60.4,
    });
  });

  it("calculates the hand-verified male gain fixture", () => {
    const answers: AssessmentAnswers = {
      gender: "male",
      goal: "gain_weight",
      ageYears: 35,
      heightCm: 178,
      weightKg: 70,
      targetWeightKg: 78,
      exerciseDaysPerWeek: 4,
    };
    const result = calculateHealthPlan(answers, AS_OF);

    expect(result).toMatchObject({
      bmrKcal: 1643,
      tdeeKcal: 2550,
      dailyCalorieTarget: 2810,
      targetDate: "2027-08-20",
      estimatedWeeks: 34,
      weeklyRateKg: 0.24,
      planFlags: [],
    });
    expect(result.projection[0]?.weightKg).toBe(70);
    expect(result.projection[12]?.weightKg).toBeGreaterThan(70);
  });

  it("does not give a target date for maintain goals", () => {
    const answers: AssessmentAnswers = {
      ...SAMPLE_ANSWERS,
      goal: "maintain_weight",
      targetWeightKg: 65,
    };
    const result = calculateHealthPlan(answers, AS_OF);

    expect(result.targetDate).toBeNull();
    expect(result.estimatedWeeks).toBe(0);
    expect(result.weeklyRateKg).toBe(0);
    expect(result.dailyCalorieTarget).toBe(2120);
    expect(result.projection).toHaveLength(13);
    expect(result.projection.every((point) => point.weightKg === 65)).toBe(true);
  });

  it("stops the curve at the target when it is reached within 12 weeks", () => {
    const answers: AssessmentAnswers = {
      gender: "female",
      goal: "lose_weight",
      ageYears: 30,
      heightCm: 170,
      weightKg: 70,
      targetWeightKg: 68,
      exerciseDaysPerWeek: 7,
    };
    const result = calculateHealthPlan(answers, AS_OF);

    expect(result.estimatedWeeks).toBe(5);
    expect(result.projection).toHaveLength(6);
    expect(result.projection.at(-1)?.weightKg).toBe(68);
    expect(result.projection.at(-1)?.week).toBe(5);
  });

  it("maps every exercise-day boundary to the intended activity factor", () => {
    expect([0, 1, 2].map(activityFactor)).toEqual([1.2, 1.375, 1.375]);
    expect([3, 4].map(activityFactor)).toEqual([1.55, 1.55]);
    expect([5, 6].map(activityFactor)).toEqual([1.725, 1.725]);
    expect(activityFactor(7)).toBe(1.9);
  });

  it("classifies BMI at the exact boundaries", () => {
    expect(classifyBmi(18.49)).toBe("underweight");
    expect(classifyBmi(18.5)).toBe("normal");
    expect(classifyBmi(24.99)).toBe("normal");
    expect(classifyBmi(25)).toBe("overweight");
    expect(classifyBmi(29.99)).toBe("overweight");
    expect(classifyBmi(30)).toBe("obese");
  });

  it("uses the sex-specific calorie floors", () => {
    expect(sexCalorieFloor("female")).toBe(1200);
    expect(sexCalorieFloor("male")).toBe(1500);
    expect(calorieFloorKcal("female", 1351)).toBe(1360);
    expect(calorieFloorKcal("male", 1400)).toBe(1500);
  });

  it("rejects any calorie plan when estimated TDEE is below the safety floor", () => {
    const answers: AssessmentAnswers = {
      gender: "female",
      goal: "maintain_weight",
      ageYears: 100,
      heightCm: 100,
      weightKg: 25,
      targetWeightKg: 25,
      exerciseDaysPerWeek: 0,
    };
    const result = calculateHealthPlan(answers, AS_OF);

    expect(result.planFlags).toContain("REQUIRES_PROFESSIONAL_REVIEW");
    expect(result.dailyCalorieTarget).toBeNull();
    expect(result.targetDate).toBeNull();
    expect(result.estimatedWeeks).toBeNull();
    expect(result.weeklyRateKg).toBeNull();
    expect(result.projection).toEqual([]);
  });

  it("reports CALORIE_FLOOR_APPLIED when the deficit would cross the floor", () => {
    const answers: AssessmentAnswers = {
      gender: "female",
      goal: "lose_weight",
      ageYears: 65,
      heightCm: 160,
      weightKg: 50,
      targetWeightKg: 48,
      exerciseDaysPerWeek: 0,
    };
    const result = calculateHealthPlan(answers, AS_OF);

    expect(result.planFlags).toContain("CALORIE_FLOOR_APPLIED");
    expect(result.dailyCalorieTarget).toBe(1200);
    expect(result.estimatedWeeks).toBe(110);
    expect(result.targetDate).not.toBeNull();
  });

  it("does not divide by zero when the floor makes a deficit impossible", () => {
    const answers: AssessmentAnswers = {
      gender: "female",
      goal: "lose_weight",
      ageYears: 65,
      heightCm: 160,
      weightKg: 48.5,
      targetWeightKg: 47.5,
      exerciseDaysPerWeek: 0,
    };
    const result = calculateHealthPlan(answers, AS_OF);

    expect(result.planFlags).toEqual(
      expect.arrayContaining(["CALORIE_FLOOR_APPLIED", "NO_SAFE_DEFICIT"]),
    );
    expect(result.bmrKcal).toBe(999);
    expect(result.tdeeKcal).toBe(1200);
    expect(result.dailyCalorieTarget).toBeNull();
    expect(result.targetDate).toBeNull();
    expect(result.estimatedWeeks).toBeNull();
    expect(result.weeklyRateKg).toBeNull();
    expect(result.projection).toEqual([]);
  });

  it("is deterministic and never emits non-finite values across legal extremes", () => {
    const grid: AssessmentAnswers[] = [
      {
        gender: "male",
        goal: "lose_weight",
        ageYears: 18,
        heightCm: 250,
        weightKg: 350,
        targetWeightKg: 180,
        exerciseDaysPerWeek: 7,
      },
      {
        gender: "female",
        goal: "gain_weight",
        ageYears: 100,
        heightCm: 100,
        weightKg: 25,
        targetWeightKg: 40,
        exerciseDaysPerWeek: 0,
      },
      {
        gender: "female",
        goal: "lose_weight",
        ageYears: 100,
        heightCm: 250,
        weightKg: 350,
        targetWeightKg: 110,
        exerciseDaysPerWeek: 1,
      },
    ];

    for (const answers of grid) {
      const first = calculateHealthPlan(answers, AS_OF);
      const second = calculateHealthPlan(answers, AS_OF);
      expect(first).toEqual(second);
      const values = [
        first.bmi,
        first.bmrKcal,
        first.tdeeKcal,
        first.dailyCalorieTarget,
        first.weeklyRateKg,
      ];
      expect(values.every((value) => value === null || Number.isFinite(value))).toBe(true);
      if (first.targetDate) {
        expect(first.targetDate >= AS_OF).toBe(true);
      }
      for (const point of first.projection) {
        expect(Number.isFinite(point.weightKg)).toBe(true);
        expect(Number.isFinite(point.bmi)).toBe(true);
      }
    }
  });

  it("builds a preview range that never falls below the safety floor", () => {
    expect(previewCalorieRange(1700, 1370)).toEqual({ min: 1600, max: 1800 });
    expect(previewCalorieRange(1200, 1200)).toEqual({ min: 1200, max: 1300 });
    expect(previewCalorieRange(null, 1200)).toBeNull();
  });

  it("adds days using calendar dates without timezone drift", () => {
    expect(addDaysToDate("2026-12-25", 7)).toBe("2027-01-01");
    expect(addDaysToDate("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDaysToDate("2027-02-28", 1)).toBe("2027-03-01");
    expect(() => addDaysToDate("2026-02-30", 0)).toThrow();
  });
});
