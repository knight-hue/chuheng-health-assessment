import type { NextRequest } from "next/server";

import { AppError } from "@/domain/errors";
import { parseStepRequest } from "@/domain/schemas";
import { isStepKey } from "@/domain/steps";
import { authenticateRequest } from "@/server/auth";
import {
  assertTrustedOrigin,
  ok,
  readJsonBody,
  withApiHandler,
} from "@/server/http";
import { saveStep } from "@/server/services/assessment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ step: string }> };

export async function PUT(request: NextRequest, context: RouteContext) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await authenticateRequest(request);
    const { step } = await context.params;
    if (!isStepKey(step)) {
      throw new AppError(404, "STEP_NOT_FOUND", "测评步骤不存在");
    }

    const body = await readJsonBody(request);
    const parsed = parseStepRequest(step, body);
    const result = await saveStep(user.id, parsed);
    return ok(result);
  });
}
