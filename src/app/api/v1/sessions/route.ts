import type { NextRequest } from "next/server";

import {
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/server/auth";
import {
  assertTrustedOrigin,
  ok,
  withApiHandler,
} from "@/server/http";
import { startOrResumeSession } from "@/server/services/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return withApiHandler(async () => {
    assertTrustedOrigin(request);
    const existingToken = request.cookies.get(SESSION_COOKIE)?.value;
    const result = await startOrResumeSession(existingToken);
    const response = ok(
      {
        session: result.session,
        assessment: result.assessment,
      },
      result.isNew ? 201 : 200,
    );

    if (result.rawToken) {
      response.cookies.set(
        SESSION_COOKIE,
        result.rawToken,
        sessionCookieOptions(new Date(result.session.expiresAt)),
      );
    }
    return response;
  });
}
