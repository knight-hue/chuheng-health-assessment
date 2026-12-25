import type { NextRequest } from "next/server";

import { checkoutRequestSchema } from "@/domain/schemas";
import { authenticateRequest } from "@/server/auth";
import {
  assertTrustedOrigin,
  ok,
  readJsonBody,
  withApiHandler,
} from "@/server/http";
import { createCheckout } from "@/server/services/subscription";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const { user } = await authenticateRequest(request);
    const body = await readJsonBody(request);
    checkoutRequestSchema.parse(body);
    const result = await createCheckout(user.id);
    return ok(result.view, result.created ? 201 : 200);
  });
}
