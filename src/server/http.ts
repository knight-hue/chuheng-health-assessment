import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";

import { AppError } from "@/domain/errors";
import type { ApiSuccess } from "@/domain/contracts";

export const MAX_BODY_BYTES = 16 * 1024;

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  "Content-Type": "application/json; charset=utf-8",
};

function responseHeaders(): HeadersInit {
  return { ...NO_STORE_HEADERS, "X-Request-Id": randomUUID() };
}

export function ok<T>(data: T, status = 200): NextResponse {
  const body: ApiSuccess<T> = { data };
  return NextResponse.json(body, { status, headers: responseHeaders() });
}

function zodDetails(error: ZodError): Array<{ path: string; code: string; message: string }> {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    code: issue.code,
    message: issue.message,
  }));
}

function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): NextResponse {
  const requestId = randomUUID();
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details === undefined ? {} : { details }),
        requestId,
      },
    },
    {
      status,
      headers: {
        ...NO_STORE_HEADERS,
        "X-Request-Id": requestId,
      },
    },
  );
}

export async function withApiHandler(
  handler: () => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof ZodError) {
      return errorResponse(422, "VALIDATION_ERROR", "请求参数不合法", zodDetails(error));
    }
    if (error instanceof AppError) {
      return errorResponse(
        error.statusCode,
        error.code,
        error.message,
        error.details,
      );
    }

    const requestId = randomUUID();
    console.error("[api] unhandled error", {
      requestId,
      name: error instanceof Error ? error.name : "UnknownError",
      message: error instanceof Error ? error.message : String(error),
    });
    return errorResponse(500, "INTERNAL_ERROR", "服务器暂时无法处理请求，请稍后重试");
  }
}

export function readJsonBody(request: NextRequest): Promise<unknown> {
  return (async () => {
    const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
    if (contentType !== "application/json") {
      throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "请求必须使用 application/json");
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      throw new AppError(413, "PAYLOAD_TOO_LARGE", "请求体过大");
    }

    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) {
      throw new AppError(413, "PAYLOAD_TOO_LARGE", "请求体过大");
    }

    try {
      return JSON.parse(text);
    } catch {
      throw new AppError(400, "INVALID_JSON", "请求体不是合法的 JSON");
    }
  })();
}

export function assertTrustedOrigin(request: NextRequest): void {
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") {
    return;
  }

  const origin = request.headers.get("origin");
  if (!origin) return;

  const normalize = (value: string | undefined): string | null => {
    if (!value) return null;
    try {
      return new URL(value).origin;
    } catch {
      return null;
    }
  };

  const allowedOrigins = new Set<string>();
  const requestOrigin = normalize(request.nextUrl.origin);
  if (requestOrigin) allowedOrigins.add(requestOrigin);
  const configuredOrigin = normalize(process.env.APP_ORIGIN);
  if (configuredOrigin) allowedOrigins.add(configuredOrigin);

  // Vercel exposes these deployment hostnames without a scheme. Accepting the
  // current deployment's own origin keeps preview deployments usable without
  // weakening the cross-origin check.
  for (const variable of [
    "VERCEL_URL",
    "VERCEL_BRANCH_URL",
    "VERCEL_PROJECT_PRODUCTION_URL",
  ]) {
    const value = process.env[variable];
    if (!value) continue;
    const deploymentOrigin = normalize(
      value.startsWith("http://") || value.startsWith("https://")
        ? value
        : `https://${value}`,
    );
    if (deploymentOrigin) allowedOrigins.add(deploymentOrigin);
  }

  const incomingOrigin = normalize(origin);
  if (!incomingOrigin || !allowedOrigins.has(incomingOrigin)) {
    throw new AppError(403, "ORIGIN_NOT_ALLOWED", "请求来源不受信任");
  }
}
