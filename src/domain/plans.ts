import type { PlanCode } from "./types";

export const PREMIUM_PLAN = {
  code: "premium_30d" satisfies PlanCode,
  priceCents: 3900,
  currency: "CNY",
  durationDays: 30,
  benefits: [
    "精准每日摄入",
    "预计达成日期",
    "12 周趋势曲线",
    "计划安全提示",
  ],
} as const;

export const PLAN_CODES = [PREMIUM_PLAN.code] as const;
