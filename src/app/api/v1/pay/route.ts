import type { NextRequest } from "next/server";

import { payRequestSchema } from "@/domain/schemas";
import { authenticateRequest } from "@/server/auth";
import {
  assertTrustedOrigin,
  ok,
  readJsonBody,
  withApiHandler,
} from "@/server/http";
import { pay } from "@/server/services/subscription";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await authenticateRequest(request);
    const body = await readJsonBody(request);
    const { paymentId } = payRequestSchema.parse(body);
    const result = await pay(user.id, paymentId);
    return ok(result);
  });
}
