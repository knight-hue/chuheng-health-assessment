export const GENDERS = ["female", "male"] as const;
export type Gender = (typeof GENDERS)[number];

export const GOALS = [
  "lose_weight",
  "gain_weight",
  "maintain_weight",
] as const;
export type Goal = (typeof GOALS)[number];

export const BMI_CATEGORIES = [
  "underweight",
  "normal",
  "overweight",
  "obese",
] as const;
export type BmiCategory = (typeof BMI_CATEGORIES)[number];

export const STEP_KEYS = [
  "gender",
  "goal",
  "age",
  "height",
  "weight",
  "target-weight",
  "activity",
] as const;
export type StepKey = (typeof STEP_KEYS)[number];

export const ANSWER_FIELDS = [
  "gender",
  "goal",
  "ageYears",
  "heightCm",
  "weightKg",
  "targetWeightKg",
  "exerciseDaysPerWeek",
] as const;
export type AnswerField = (typeof ANSWER_FIELDS)[number];

export type AssessmentAnswers = {
  gender: Gender;
  goal: Goal;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  exerciseDaysPerWeek: number;
};

export type AnswerValues = {
  [K in AnswerField]: AssessmentAnswers[K] | null;
};

export const PLAN_FLAGS = [
  "CALORIE_FLOOR_APPLIED",
  "NO_SAFE_DEFICIT",
  "REQUIRES_PROFESSIONAL_REVIEW",
] as const;
export type PlanFlag = (typeof PLAN_FLAGS)[number];

export type ProjectionPoint = {
  week: number;
  date: string;
  weightKg: number;
  bmi: number;
};

export type PlanCode = "premium_30d";

export const SUBSCRIPTION_STATUSES = [
  "pending",
  "active",
  "expired",
  "canceled",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];
