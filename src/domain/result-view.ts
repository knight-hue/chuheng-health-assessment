import {
  calorieFloorKcal,
  previewCalorieRange,
} from "./algorithm";
import { PREMIUM_PLAN } from "./plans";
import type {
  PreviewResultView,
  PremiumResultView,
  ResultView,
} from "./contracts";
import type {
  BmiCategory,
  Gender,
  PlanFlag,
  ProjectionPoint,
} from "./types";

export type ResultSource = {
  gender: Gender;
  targetWeightKg: number;
  computedAt: string;
  bmi: number;
  bmiCategory: BmiCategory;
  bmrKcal: number;
  tdeeKcal: number;
  dailyCalorieTarget: number | null;
  targetDate: string | null;
  estimatedWeeks: number | null;
  weeklyRateKg: number | null;
  projection: ProjectionPoint[];
  planFlags: PlanFlag[];
  algorithmVersion: string;
};

export function buildResultView(
  source: ResultSource,
  isPremium: boolean,
): ResultView {
  const floorKcal = calorieFloorKcal(source.gender, source.bmrKcal);
  const summary = {
    bmi: source.bmi,
    bmiCategory: source.bmiCategory,
    dailyCalorieRangeKcal: previewCalorieRange(
      source.dailyCalorieTarget,
      floorKcal,
    ),
  };

  if (!isPremium) {
    const preview: PreviewResultView = {
      tier: "preview",
      computedAt: source.computedAt,
      summary,
      paywall: {
        planCode: PREMIUM_PLAN.code,
        price: {
          amountCents: PREMIUM_PLAN.priceCents,
          currency: PREMIUM_PLAN.currency,
        },
        benefits: [...PREMIUM_PLAN.benefits],
      },
    };
    return preview;
  }

  const premium: PremiumResultView = {
    tier: "premium",
    computedAt: source.computedAt,
    summary,
    details: {
      dailyCalorieTargetKcal: source.dailyCalorieTarget,
      bmrKcal: source.bmrKcal,
      tdeeKcal: source.tdeeKcal,
      targetWeightKg: source.targetWeightKg,
      targetDate: source.targetDate,
      estimatedWeeks: source.estimatedWeeks,
      weeklyRateKg: source.weeklyRateKg,
      planFlags: source.planFlags,
      projection: source.projection,
      algorithmVersion: source.algorithmVersion,
    },
  };

  return premium;
}
