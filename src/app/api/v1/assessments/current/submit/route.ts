import type { NextRequest } from "next/server";

import { submitRequestSchema } from "@/domain/schemas";
import { authenticateRequest } from "@/server/auth";
import {
  assertTrustedOrigin,
  ok,
  readJsonBody,
  withApiHandler,
} from "@/server/http";
import { submitAssessment } from "@/server/services/assessment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await authenticateRequest(request);
    const body = await readJsonBody(request);
    const { expectedVersion } = submitRequestSchema.parse(body);
    const assessment = await submitAssessment(user.id, expectedVersion);
    return ok({ assessment });
  });
}
