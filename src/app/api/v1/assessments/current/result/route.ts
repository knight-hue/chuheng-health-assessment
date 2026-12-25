import type { NextRequest } from "next/server";

import { authenticateRequest } from "@/server/auth";
import { ok, withApiHandler } from "@/server/http";
import { getResultForUser } from "@/server/services/result";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return withApiHandler(async () => {
    const { user } = await authenticateRequest(request);
    const result = await getResultForUser(user.id);
    return ok(result);
  });
}
