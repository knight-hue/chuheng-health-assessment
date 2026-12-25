import Decimal from "decimal.js";

import type { Goal } from "./types";

export type TargetIssue = {
  code:
    | "TARGET_DIRECTION"
    | "TARGET_BMI_TOO_LOW"
    | "TARGET_BMI_TOO_HIGH"
    | "MAINTAIN_TARGET_MISMATCH";
  message: string;
};

const MIN_TARGET_BMI = new Decimal("18.5");
const MAX_GAIN_TARGET_BMI = new Decimal(40);

export function targetBmi(heightCm: number, targetWeightKg: number): Decimal {
  const heightM = new Decimal(heightCm).div(100);
  return new Decimal(targetWeightKg).div(heightM.mul(heightM));
}

export function getTargetIssues(
  goal: Goal,
  heightCm: number,
  weightKg: number,
  targetWeightKg: number,
): TargetIssue[] {
  const current = new Decimal(weightKg);
  const target = new Decimal(targetWeightKg);

  if (goal === "maintain_weight") {
    return target.eq(current)
      ? []
      : [
          {
            code: "MAINTAIN_TARGET_MISMATCH",
            message: "维持体重的目标应与当前体重相同",
          },
        ];
  }

  const bmi = targetBmi(heightCm, targetWeightKg);
  const issues: TargetIssue[] = [];

  if (goal === "lose_weight") {
    if (!target.lt(current)) {
      issues.push({
        code: "TARGET_DIRECTION",
        message: "减重目标应低于当前体重",
      });
    }
    if (bmi.lt(MIN_TARGET_BMI)) {
      issues.push({
        code: "TARGET_BMI_TOO_LOW",
        message: "目标 BMI 低于健康范围（18.5），请设定更合理的目标",
      });
    }
    return issues;
  }

  if (!target.gt(current)) {
    issues.push({
      code: "TARGET_DIRECTION",
      message: "增重目标应高于当前体重",
    });
  }
  if (bmi.gt(MAX_GAIN_TARGET_BMI)) {
    issues.push({
      code: "TARGET_BMI_TOO_HIGH",
      message: "目标 BMI 超过安全范围（40），请设定更合理的目标",
    });
  }
  return issues;
}

export function isTargetValid(
  goal: Goal,
  heightCm: number,
  weightKg: number,
  targetWeightKg: number,
): boolean {
  return getTargetIssues(goal, heightCm, weightKg, targetWeightKg).length === 0;
}
