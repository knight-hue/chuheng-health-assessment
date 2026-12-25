import type {
  AssessmentState,
  CheckoutView,
  PayView,
  ResultView,
  SessionInfo,
} from "@/domain/contracts";
import type { StepKey } from "@/domain/types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId: string | null;

  constructor(args: {
    status: number;
    code: string;
    message: string;
    details?: unknown;
    requestId?: string | null;
  }) {
    super(args.message);
    this.name = "ApiError";
    this.status = args.status;
    this.code = args.code;
    this.details = args.details;
    this.requestId = args.requestId ?? null;
  }
}

type ApiPayload = {
  data?: unknown;
  error?: {
    code?: unknown;
    message?: unknown;
    details?: unknown;
    requestId?: unknown;
  };
};

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init.method ?? "GET",
      headers: init.body === undefined ? { Accept: "application/json" } : {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      message: "网络连接失败，请检查网络后重试。",
    });
  }

  let payload: ApiPayload | null = null;
  try {
    payload = (await response.json()) as ApiPayload;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new ApiError({
      status: response.status,
      code: typeof payload?.error?.code === "string" ? payload.error.code : "HTTP_ERROR",
      message:
        typeof payload?.error?.message === "string"
          ? payload.error.message
          : "请求暂时无法完成，请稍后重试。",
      details: payload?.error?.details,
      requestId: typeof payload?.error?.requestId === "string" ? payload.error.requestId : null,
    });
  }

  if (!payload || payload.data === undefined) {
    throw new ApiError({
      status: response.status,
      code: "INVALID_RESPONSE",
      message: "服务器返回了无法识别的数据。",
    });
  }

  return payload.data as T;
}

export type StartSessionData = {
  session: SessionInfo;
  assessment: AssessmentState;
};

export function startSession(): Promise<StartSessionData> {
  return request<StartSessionData>("/api/v1/sessions", { method: "POST" });
}

export function getCurrentAssessment(): Promise<{ assessment: AssessmentState }> {
  return request<{ assessment: AssessmentState }>("/api/v1/assessments/current");
}

export function saveStep(
  step: StepKey,
  data: Record<string, unknown>,
  expectedVersion: number,
): Promise<{ assessment: AssessmentState; changed: boolean }> {
  return request<{ assessment: AssessmentState; changed: boolean }>(
    `/api/v1/assessments/current/steps/${step}`,
    { method: "PUT", body: { data, expectedVersion } },
  );
}

export function submitAssessment(expectedVersion: number): Promise<{ assessment: AssessmentState }> {
  return request<{ assessment: AssessmentState }>(
    "/api/v1/assessments/current/submit",
    { method: "POST", body: { expectedVersion } },
  );
}

export function getResult(): Promise<ResultView> {
  return request<ResultView>("/api/v1/assessments/current/result");
}

export function createCheckout(planCode = "premium_30d"): Promise<CheckoutView> {
  return request<CheckoutView>("/api/v1/subscriptions/checkout", {
    method: "POST",
    body: { planCode },
  });
}

export function pay(paymentId: string): Promise<PayView> {
  return request<PayView>("/api/v1/pay", {
    method: "POST",
    body: { paymentId },
  });
}

export function apiErrorDetailsMessages(error: unknown): string[] {
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return [];
  return error.details
    .map((detail) => {
      if (detail && typeof detail === "object" && "message" in detail) {
        const message = (detail as { message?: unknown }).message;
        return typeof message === "string" ? message : null;
      }
      return null;
    })
    .filter((message): message is string => Boolean(message));
}
