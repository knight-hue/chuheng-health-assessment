import type { NextRequest } from "next/server";

import { AppError } from "@/domain/errors";
import { authenticateRequest } from "@/server/auth";
import { ok, withApiHandler } from "@/server/http";
import { toAssessmentState } from "@/server/presenters";
import { findCurrentAssessment } from "@/server/services/assessment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return withApiHandler(async () => {
    const { user } = await authenticateRequest(request);
    const assessment = await findCurrentAssessment(user.id);
    if (!assessment) {
      throw new AppError(404, "ASSESSMENT_NOT_FOUND", "还没有测评记录");
    }
    return ok({ assessment: toAssessmentState(assessment) });
  });
}
