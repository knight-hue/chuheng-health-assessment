import {
  Prisma,
  type Assessment,
  type AssessmentResult,
} from "@prisma/client";

import { calculateHealthPlan } from "@/domain/algorithm";
import { AppError } from "@/domain/errors";
import type { StepRequest } from "@/domain/schemas";
import {
  payloadValue,
  prerequisitesFor,
  STEP_ANSWER_FIELD,
  TARGET_DEPENDENCY_STEPS,
} from "@/domain/steps";
import {
  getTargetIssues,
  isTargetValid,
} from "@/domain/target";
import type {
  AnswerValues,
  AssessmentAnswers,
  Goal,
  StepKey,
} from "@/domain/types";
import { STEP_KEYS } from "@/domain/types";
import { prisma } from "@/server/db";
import {
  answerFieldValue,
  numericToNumber,
  toAssessmentState,
} from "@/server/presenters";

export type AssessmentWithResult = Assessment & {
  result: AssessmentResult | null;
};

export async function findCurrentAssessment(
  userId: string,
): Promise<Assessment | null> {
  const draft = await prisma.assessment.findFirst({
    where: { userId, status: "draft" },
    orderBy: { createdAt: "desc" },
  });
  if (draft) return draft;

  return prisma.assessment.findFirst({
    where: { userId, status: "completed" },
    orderBy: [{ completedAt: "desc" }, { createdAt: "desc" }],
  });
}

export async function findCurrentAssessmentWithResult(
  userId: string,
): Promise<AssessmentWithResult | null> {
  const draft = await prisma.assessment.findFirst({
    where: { userId, status: "draft" },
    include: { result: true },
    orderBy: { createdAt: "desc" },
  });
  if (draft) return draft;

  return prisma.assessment.findFirst({
    where: { userId, status: "completed" },
    include: { result: true },
    orderBy: [{ completedAt: "desc" }, { createdAt: "desc" }],
  });
}

function assessmentNotFound(): AppError {
  return new AppError(404, "ASSESSMENT_NOT_FOUND", "当前会话还没有测评记录");
}

function alreadyCompleted(): AppError {
  return new AppError(
    409,
    "ASSESSMENT_ALREADY_COMPLETED",
    "测评已提交，不能再修改答案",
  );
}

function versionConflict(currentVersion: number): AppError {
  return new AppError(409, "VERSION_CONFLICT", "测评已在其他地方更新", {
    currentVersion,
  });
}

function stepOutOfOrder(nextStep: StepKey, currentVersion: number): AppError {
  return new AppError(409, "STEP_OUT_OF_ORDER", "请先完成前面的步骤", {
    nextStep,
    currentVersion,
  });
}

function validationError(
  message: string,
  path: string,
  issues: Array<{ code: string; message: string }>,
): AppError {
  return new AppError(
    422,
    "VALIDATION_ERROR",
    message,
    issues.map((issue) => ({ path, ...issue })),
  );
}

export function hasStepAnswer(assessment: Assessment, step: StepKey): boolean {
  return (
    answerFieldValue(assessment, STEP_ANSWER_FIELD[step]) !== null
  );
}

function currentStepValue(assessment: Assessment, step: StepKey): string | number | null {
  return answerFieldValue(assessment, STEP_ANSWER_FIELD[step]);
}

function buildStepUpdate(
  step: StepKey,
  data: StepRequest["data"],
): Prisma.AssessmentUpdateManyMutationInput {
  switch (step) {
    case "gender":
      return { gender: (data as { gender: "female" | "male" }).gender };
    case "goal":
      return { goal: (data as { goal: Goal }).goal };
    case "age":
      return { ageYears: (data as { ageYears: number }).ageYears };
    case "height":
      return { heightCm: (data as { heightCm: number }).heightCm };
    case "weight":
      return { weightKg: (data as { weightKg: number }).weightKg };
    case "target-weight":
      return {
        targetWeightKg: (data as { targetWeightKg: number }).targetWeightKg,
      };
    case "activity":
      return {
        exerciseDaysPerWeek: (data as { exerciseDaysPerWeek: number })
          .exerciseDaysPerWeek,
      };
  }
}

function validateIncomingTarget(
  assessment: Assessment,
  data: StepRequest["data"],
): void {
  const goal = assessment.goal;
  const heightCm = numericToNumber(assessment.heightCm);
  const weightKg = numericToNumber(assessment.weightKg);
  if (goal === null || heightCm === null || weightKg === null) {
    throw new AppError(409, "STEP_OUT_OF_ORDER", "请先完成前面的步骤", {
      nextStep: "target-weight",
      currentVersion: assessment.revision,
    });
  }

  const targetWeightKg = (data as { targetWeightKg: number }).targetWeightKg;
  const issues = getTargetIssues(goal, heightCm, weightKg, targetWeightKg);
  if (issues.length > 0) {
    throw validationError("目标体重不合理", "data.targetWeightKg", issues);
  }
}

function targetRemainsValid(
  assessment: Assessment,
  step: StepKey,
  data: StepRequest["data"],
): boolean {
  const currentTarget = numericToNumber(assessment.targetWeightKg);
  if (currentTarget === null) return true;

  const goal =
    step === "goal" ? (data as { goal: Goal }).goal : assessment.goal;
  const heightCm =
    step === "height"
      ? (data as { heightCm: number }).heightCm
      : numericToNumber(assessment.heightCm);
  const weightKg =
    step === "weight"
      ? (data as { weightKg: number }).weightKg
      : numericToNumber(assessment.weightKg);

  if (goal === null || heightCm === null || weightKg === null) return false;
  return isTargetValid(goal, heightCm, weightKg, currentTarget);
}

function completeAnswers(assessment: Assessment): AssessmentAnswers | null {
  const values: AnswerValues = {
    gender: assessment.gender,
    goal: assessment.goal,
    ageYears: assessment.ageYears,
    heightCm: numericToNumber(assessment.heightCm),
    weightKg: numericToNumber(assessment.weightKg),
    targetWeightKg: numericToNumber(assessment.targetWeightKg),
    exerciseDaysPerWeek: assessment.exerciseDaysPerWeek,
  };
  if (
    values.gender === null ||
    values.goal === null ||
    values.ageYears === null ||
    values.heightCm === null ||
    values.weightKg === null ||
    values.targetWeightKg === null ||
    values.exerciseDaysPerWeek === null
  ) {
    return null;
  }
  return values as AssessmentAnswers;
}

export async function saveStep<K extends StepKey>(
  userId: string,
  request: StepRequest<K>,
): Promise<{ assessment: ReturnType<typeof toAssessmentState>; changed: boolean }> {
  const { step, data, expectedVersion } = request;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const assessment = await findCurrentAssessment(userId);
    if (!assessment) throw assessmentNotFound();
    if (assessment.status !== "draft") throw alreadyCompleted();

    const missingPrerequisite = prerequisitesFor(step).find(
      (prerequisite) => !hasStepAnswer(assessment, prerequisite),
    );
    if (missingPrerequisite) {
      throw stepOutOfOrder(missingPrerequisite, assessment.revision);
    }

    if (step === "target-weight") validateIncomingTarget(assessment, data);

    const incomingValue = payloadValue(step, data as unknown as Record<string, unknown>);
    if (currentStepValue(assessment, step) === incomingValue) {
      return { assessment: toAssessmentState(assessment), changed: false };
    }

    if (assessment.revision !== expectedVersion) {
      throw versionConflict(assessment.revision);
    }

    const update = buildStepUpdate(step, data);
    if (
      TARGET_DEPENDENCY_STEPS.includes(step) &&
      !targetRemainsValid(assessment, step, data)
    ) {
      update.targetWeightKg = null;
    }

    const updated = await prisma.assessment.updateMany({
      where: {
        id: assessment.id,
        status: "draft",
        revision: expectedVersion,
      },
      data: {
        ...update,
        revision: { increment: 1 },
        updatedAt: new Date(),
      },
    });

    if (updated.count === 1) {
      const fresh = await prisma.assessment.findUnique({
        where: { id: assessment.id },
      });
      if (!fresh) throw assessmentNotFound();
      return { assessment: toAssessmentState(fresh), changed: true };
    }
  }

  const latest = await findCurrentAssessment(userId);
  if (!latest) throw assessmentNotFound();
  if (latest.status === "completed") throw alreadyCompleted();
  throw versionConflict(latest.revision);
}

export async function submitAssessment(
  userId: string,
  expectedVersion: number,
): Promise<ReturnType<typeof toAssessmentState>> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const assessment = await findCurrentAssessment(userId);
    if (!assessment) throw assessmentNotFound();
    if (assessment.status === "completed") return toAssessmentState(assessment);

    const answers = completeAnswers(assessment);
    if (!answers) {
      const missingSteps = STEP_KEYS.filter(
        (step) => !hasStepAnswer(assessment, step),
      );
      throw new AppError(409, "ASSESSMENT_INCOMPLETE", "请先完成全部步骤", {
        missingSteps,
        nextStep: missingSteps[0] ?? null,
        currentVersion: assessment.revision,
      });
    }

    const targetIssues = getTargetIssues(
      answers.goal,
      answers.heightCm,
      answers.weightKg,
      answers.targetWeightKg,
    );
    if (targetIssues.length > 0) {
      throw validationError(
        "目标体重不合理",
        "data.targetWeightKg",
        targetIssues,
      );
    }

    if (assessment.revision !== expectedVersion) {
      throw versionConflict(assessment.revision);
    }

    const now = new Date();
    const asOfDate = now.toISOString().slice(0, 10);
    const calculated = calculateHealthPlan(answers, asOfDate);

    try {
      const updated = await prisma.$transaction(async (tx) => {
        const transition = await tx.assessment.updateMany({
          where: {
            id: assessment.id,
            status: "draft",
            revision: expectedVersion,
          },
          data: {
            status: "completed",
            completedAt: now,
            revision: { increment: 1 },
            updatedAt: now,
          },
        });
        if (transition.count !== 1) return null;

        await tx.assessmentResult.create({
          data: {
            assessmentId: assessment.id,
            algorithmVersion: calculated.algorithmVersion,
            bmi: calculated.bmi,
            bmiCategory: calculated.bmiCategory,
            bmrKcal: calculated.bmrKcal,
            tdeeKcal: calculated.tdeeKcal,
            dailyCalorieTarget: calculated.dailyCalorieTarget,
            targetDate: calculated.targetDate
              ? new Date(`${calculated.targetDate}T00:00:00.000Z`)
              : null,
            estimatedWeeks: calculated.estimatedWeeks,
            weeklyRateKg: calculated.weeklyRateKg,
            projection: calculated.projection as unknown as Prisma.InputJsonValue,
            planFlags: calculated.planFlags,
            computedAt: now,
          },
        });

        return tx.assessment.findUnique({ where: { id: assessment.id } });
      });

      if (updated) return toAssessmentState(updated);
    } catch (error) {
      if (
        !(
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        )
      ) {
        throw error;
      }
    }
  }

  const latest = await findCurrentAssessment(userId);
  if (!latest) throw assessmentNotFound();
  if (latest.status === "completed") return toAssessmentState(latest);
  throw versionConflict(latest.revision);
}
