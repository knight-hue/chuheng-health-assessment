import {
  ANSWER_FIELDS,
  STEP_KEYS,
  type AnswerField,
  type StepKey,
} from "./types";

export const STEP_ANSWER_FIELD: Record<StepKey, AnswerField> = {
  gender: "gender",
  goal: "goal",
  age: "ageYears",
  height: "heightCm",
  weight: "weightKg",
  "target-weight": "targetWeightKg",
  activity: "exerciseDaysPerWeek",
};

export const STEP_INDEX: Record<StepKey, number> = Object.fromEntries(
  STEP_KEYS.map((step, index) => [step, index]),
) as Record<StepKey, number>;

// Steps whose value contributes to whether an existing target weight is valid.
export const TARGET_DEPENDENCY_STEPS: readonly StepKey[] = [
  "goal",
  "height",
  "weight",
];

export const STEP_LABELS: Record<StepKey, string> = {
  gender: "性别",
  goal: "目标",
  age: "年龄",
  height: "身高",
  weight: "当前体重",
  "target-weight": "目标体重",
  activity: "运动频率",
};

export function isStepKey(value: string): value is StepKey {
  return (STEP_KEYS as readonly string[]).includes(value);
}

export function prerequisitesFor(step: StepKey): StepKey[] {
  return STEP_KEYS.slice(0, STEP_INDEX[step]);
}

export function isAnswerField(value: string): value is AnswerField {
  return (ANSWER_FIELDS as readonly string[]).includes(value);
}

export function stepValue(
  assessment: Record<AnswerField, unknown> | Partial<Record<AnswerField, unknown>>,
  step: StepKey,
): unknown {
  return assessment[STEP_ANSWER_FIELD[step]];
}

export function payloadValue(step: StepKey, data: Record<string, unknown>): unknown {
  const field = STEP_ANSWER_FIELD[step];
  return (data as Record<string, unknown>)[field];
}
