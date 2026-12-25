import type { Assessment, AssessmentResult } from "@prisma/client";

import type { AssessmentState } from "@/domain/contracts";
import type { ResultSource } from "@/domain/result-view";
import { STEP_ANSWER_FIELD } from "@/domain/steps";
import { isTargetValid } from "@/domain/target";
import { STEP_KEYS } from "@/domain/types";
import type {
  AnswerValues,
  BmiCategory,
  PlanFlag,
  ProjectionPoint,
  StepKey,
} from "@/domain/types";

type NumericLike = number | { toNumber(): number };

export function numericToNumber(value: NumericLike | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return typeof value === "number" ? value : value.toNumber();
}

export function mustNumber(value: NumericLike | null | undefined, field: string): number {
  const number = numericToNumber(value);
  if (number === null) throw new Error(`Missing numeric value: ${field}`);
  return number;
}

export function dateToDateOnly(value: Date | null | undefined): string | null {
  if (!value) return null;
  return value.toISOString().slice(0, 10);
}

export function answerValuesFromAssessment(assessment: Assessment): AnswerValues {
  return {
    gender: assessment.gender,
    goal: assessment.goal,
    ageYears: assessment.ageYears,
    heightCm: numericToNumber(assessment.heightCm),
    weightKg: numericToNumber(assessment.weightKg),
    targetWeightKg: numericToNumber(assessment.targetWeightKg),
    exerciseDaysPerWeek: assessment.exerciseDaysPerWeek,
  };
}

export function answerFieldValue(
  assessment: Assessment,
  field: keyof AnswerValues,
): string | number | null {
  switch (field) {
    case "gender":
      return assessment.gender;
    case "goal":
      return assessment.goal;
    case "ageYears":
      return assessment.ageYears;
    case "heightCm":
      return numericToNumber(assessment.heightCm);
    case "weightKg":
      return numericToNumber(assessment.weightKg);
    case "targetWeightKg":
      return numericToNumber(assessment.targetWeightKg);
    case "exerciseDaysPerWeek":
      return assessment.exerciseDaysPerWeek;
  }
}

export function toAssessmentState(assessment: Assessment): AssessmentState {
  const answers = answerValuesFromAssessment(assessment);
  const completedSteps = STEP_KEYS.filter(
    (step) => answers[STEP_ANSWER_FIELD[step]] !== null,
  );
  const firstMissing = STEP_KEYS.find(
    (step) => answers[STEP_ANSWER_FIELD[step]] === null,
  );

  const allPresent = firstMissing === undefined;
  const targetValid =
    allPresent &&
    answers.goal !== null &&
    answers.heightCm !== null &&
    answers.weightKg !== null &&
    answers.targetWeightKg !== null &&
    isTargetValid(
      answers.goal,
      answers.heightCm,
      answers.weightKg,
      answers.targetWeightKg,
    );

  let nextStep: StepKey | null = null;
  if (assessment.status === "draft") {
    nextStep = firstMissing ?? (targetValid ? null : "target-weight");
  }

  return {
    id: assessment.id,
    status: assessment.status,
    version: assessment.revision,
    schemaVersion: assessment.schemaVersion,
    answers,
    progress: {
      completedSteps: [...completedSteps],
      nextStep,
      canSubmit:
        assessment.status === "draft" && allPresent && targetValid,
    },
    completedAt: assessment.completedAt?.toISOString() ?? null,
    resultAvailable: assessment.status === "completed",
  };
}

export function toResultSource(
  assessment: Assessment,
  result: AssessmentResult,
): ResultSource {
  if (!assessment.gender) {
    throw new Error("Completed assessment is missing gender");
  }
  return {
    gender: assessment.gender,
    targetWeightKg: mustNumber(assessment.targetWeightKg, "targetWeightKg"),
    computedAt: result.computedAt.toISOString(),
    bmi: mustNumber(result.bmi, "bmi"),
    bmiCategory: result.bmiCategory as BmiCategory,
    bmrKcal: result.bmrKcal,
    tdeeKcal: result.tdeeKcal,
    dailyCalorieTarget: result.dailyCalorieTarget,
    targetDate: dateToDateOnly(result.targetDate),
    estimatedWeeks: result.estimatedWeeks,
    weeklyRateKg: numericToNumber(result.weeklyRateKg),
    projection: result.projection as unknown as ProjectionPoint[],
    planFlags: result.planFlags as PlanFlag[],
    algorithmVersion: result.algorithmVersion,
  };
}
