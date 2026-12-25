import { AppError } from "@/domain/errors";
import { isEntitled } from "@/domain/entitlement";
import { buildResultView } from "@/domain/result-view";
import type { ResultView } from "@/domain/contracts";
import { prisma } from "@/server/db";
import { toResultSource } from "@/server/presenters";
import { findCurrentAssessmentWithResult } from "@/server/services/assessment";

export async function getResultForUser(
  userId: string,
  now: Date = new Date(),
): Promise<ResultView> {
  const assessment = await findCurrentAssessmentWithResult(userId);
  if (!assessment) {
    throw new AppError(404, "ASSESSMENT_NOT_FOUND", "还没有测评记录");
  }
  if (assessment.status !== "completed" || !assessment.result) {
    throw new AppError(409, "ASSESSMENT_NOT_COMPLETED", "请先完成测评");
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId },
    select: { status: true, currentPeriodEnd: true },
  });

  return buildResultView(
    toResultSource(assessment, assessment.result),
    isEntitled(subscription, now),
  );
}
