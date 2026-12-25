import type { StepRequest } from "@/domain/schemas";
import type { StepKey } from "@/domain/types";

export const VALID_STEPS: Array<{
  step: StepKey;
  data: StepRequest["data"];
}> = [
  { step: "gender", data: { gender: "female" } },
  { step: "goal", data: { goal: "lose_weight" } },
  { step: "age", data: { ageYears: 30 } },
  {
    step: "height",
    data: { heightCm: 165 },
  },
  {
    step: "weight",
    data: { weightKg: 65 },
  },
  {
    step: "target-weight",
    data: { targetWeightKg: 58 },
  },
  { step: "activity", data: { exerciseDaysPerWeek: 3 } },
];

export const SAMPLE_ANSWERS = {
  gender: "female" as const,
  goal: "lose_weight" as const,
  ageYears: 30,
  heightCm: 165,
  weightKg: 65,
  targetWeightKg: 58,
  exerciseDaysPerWeek: 3,
};
