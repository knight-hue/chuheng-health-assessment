import Decimal from "decimal.js";

import type {
  AssessmentAnswers,
  BmiCategory,
  Gender,
  PlanFlag,
  ProjectionPoint,
} from "./types";

export const ALGORITHM_VERSION = "2026.1";

const KCAL_PER_KG = new Decimal(7700);
const MAX_LOSS_DEFICIT = new Decimal(500);
const MAX_GAIN_SURPLUS = new Decimal(300);

export type HealthCalculation = {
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

export function round2(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function round1(value: Decimal): Decimal {
  return value.toDecimalPlaces(1, Decimal.ROUND_HALF_UP);
}

function roundInt(value: Decimal): number {
  return value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

function roundToNearest10(value: Decimal): number {
  return value.div(10).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).mul(10).toNumber();
}

function ceilToNearest10(value: Decimal | number): number {
  return new Decimal(value)
    .div(10)
    .toDecimalPlaces(0, Decimal.ROUND_CEIL)
    .mul(10)
    .toNumber();
}

export function classifyBmi(bmi: number): BmiCategory {
  if (bmi < 18.5) return "underweight";
  if (bmi < 25) return "normal";
  if (bmi < 30) return "overweight";
  return "obese";
}

export function activityFactor(exerciseDaysPerWeek: number): number {
  if (exerciseDaysPerWeek === 0) return 1.2;
  if (exerciseDaysPerWeek <= 2) return 1.375;
  if (exerciseDaysPerWeek <= 4) return 1.55;
  if (exerciseDaysPerWeek <= 6) return 1.725;
  return 1.9;
}

export function sexCalorieFloor(gender: Gender): number {
  return gender === "female" ? 1200 : 1500;
}

export function calorieFloorKcal(gender: Gender, bmrKcal: number): number {
  return ceilToNearest10(Math.max(sexCalorieFloor(gender), bmrKcal));
}

export function previewCalorieRange(
  dailyCalorieTarget: number | null,
  floorKcal: number,
): { min: number; max: number } | null {
  if (dailyCalorieTarget === null) return null;
  return {
    min: Math.max(floorKcal, dailyCalorieTarget - 100),
    max: dailyCalorieTarget + 100,
  };
}

export function addDaysToDate(date: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error(`Invalid date: ${date}`);

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error(`Invalid date: ${date}`);
  }
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function assertValidDate(date: string): void {
  addDaysToDate(date, 0);
}

function buildProjection(args: {
  answers: AssessmentAnswers;
  asOfDate: string;
  weeklyRateRaw: Decimal | null;
  estimatedWeeks: number | null;
  heightM: Decimal;
}): ProjectionPoint[] {
  const { answers, asOfDate, weeklyRateRaw, estimatedWeeks, heightM } = args;
  const current = new Decimal(answers.weightKg);
  const target = new Decimal(answers.targetWeightKg);

  if (estimatedWeeks === null) return [];

  const maintain = answers.goal === "maintain_weight";
  const maxWeek = maintain ? 12 : Math.min(12, estimatedWeeks);
  const direction = maintain ? 0 : target.gt(current) ? 1 : -1;
  const points: ProjectionPoint[] = [];

  for (let week = 0; week <= maxWeek; week += 1) {
    let raw = current;
    if (!maintain && weeklyRateRaw) {
      raw = current.plus(weeklyRateRaw.mul(direction).mul(week));
      raw =
        direction > 0
          ? Decimal.min(raw, target)
          : Decimal.max(raw, target);
    }
    const weight = round1(raw);
    points.push({
      week,
      date: addDaysToDate(asOfDate, week * 7),
      weightKg: weight.toNumber(),
      bmi: round2(weight.div(heightM.mul(heightM))).toNumber(),
    });
  }

  return points;
}

export function calculateHealthPlan(
  answers: AssessmentAnswers,
  asOfDate: string,
): HealthCalculation {
  assertValidDate(asOfDate);

  const heightM = new Decimal(answers.heightCm).div(100);
  const bmiDecimal = round2(new Decimal(answers.weightKg).div(heightM.mul(heightM)));
  const bmi = bmiDecimal.toNumber();
  const bmiCategory = classifyBmi(bmi);

  const bmrRaw = new Decimal(answers.weightKg)
    .mul(10)
    .plus(new Decimal(answers.heightCm).mul("6.25"))
    .minus(new Decimal(answers.ageYears).mul(5))
    .plus(answers.gender === "male" ? 5 : -161);
  const bmrKcal = roundInt(bmrRaw);
  const factor = activityFactor(answers.exerciseDaysPerWeek);
  const tdeeKcal = roundToNearest10(new Decimal(bmrKcal).mul(factor));
  const floorKcal = calorieFloorKcal(answers.gender, bmrKcal);
  const floorDecimal = new Decimal(floorKcal);
  const tdeeDecimal = new Decimal(tdeeKcal);

  const base = {
    bmi,
    bmiCategory,
    bmrKcal,
    tdeeKcal,
    algorithmVersion: ALGORITHM_VERSION,
  } as const;

  if (tdeeKcal < floorKcal) {
    return {
      ...base,
      dailyCalorieTarget: null,
      targetDate: null,
      estimatedWeeks: null,
      weeklyRateKg: null,
      projection: [],
      planFlags: ["REQUIRES_PROFESSIONAL_REVIEW"],
    };
  }

  if (answers.goal === "maintain_weight") {
    return {
      ...base,
      dailyCalorieTarget: tdeeKcal,
      targetDate: null,
      estimatedWeeks: 0,
      weeklyRateKg: 0,
      projection: buildProjection({
        answers,
        asOfDate,
        weeklyRateRaw: new Decimal(0),
        estimatedWeeks: 0,
        heightM,
      }),
      planFlags: [],
    };
  }

  const flags: PlanFlag[] = [];
  let dailyCalorieTarget: number;
  let weeklyRateRaw: Decimal;

  if (answers.goal === "lose_weight") {
    const deficit = Decimal.min(MAX_LOSS_DEFICIT, tdeeDecimal.mul("0.20"));
    const rawTarget = tdeeDecimal.minus(deficit);
    if (rawTarget.lt(floorDecimal)) {
      flags.push("CALORIE_FLOOR_APPLIED");
    }
    const candidate = Decimal.max(rawTarget, floorDecimal);
    dailyCalorieTarget = roundToNearest10(candidate);

    if (dailyCalorieTarget >= tdeeKcal) {
      return {
        ...base,
        dailyCalorieTarget: null,
        targetDate: null,
        estimatedWeeks: null,
        weeklyRateKg: null,
        projection: [],
        planFlags: [...flags, "NO_SAFE_DEFICIT"],
      };
    }
    weeklyRateRaw = tdeeDecimal.minus(dailyCalorieTarget).mul(7).div(KCAL_PER_KG);
  } else {
    const surplus = Decimal.min(MAX_GAIN_SURPLUS, tdeeDecimal.mul("0.10"));
    dailyCalorieTarget = roundToNearest10(tdeeDecimal.plus(surplus));
    if (dailyCalorieTarget <= tdeeKcal) dailyCalorieTarget += 10;
    weeklyRateRaw = new Decimal(dailyCalorieTarget).minus(tdeeDecimal).mul(7).div(KCAL_PER_KG);
  }

  const targetWeight = new Decimal(answers.targetWeightKg);
  const currentWeight = new Decimal(answers.weightKg);
  const estimatedWeeks = targetWeight
    .minus(currentWeight)
    .abs()
    .div(weeklyRateRaw)
    .ceil()
    .toNumber();
  const targetDate = addDaysToDate(asOfDate, estimatedWeeks * 7);

  return {
    ...base,
    dailyCalorieTarget,
    targetDate,
    estimatedWeeks,
    weeklyRateKg: round2(weeklyRateRaw).toNumber(),
    projection: buildProjection({
      answers,
      asOfDate,
      weeklyRateRaw,
      estimatedWeeks,
      heightM,
    }),
    planFlags: flags,
  };
}
