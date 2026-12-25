import { NextRequest } from "next/server";

import { GET as getCurrentAssessment } from "@/app/api/v1/assessments/current/route";
import { GET as getResult } from "@/app/api/v1/assessments/current/result/route";
import { PUT as putStep } from "@/app/api/v1/assessments/current/steps/[step]/route";
import { POST as submitAssessment } from "@/app/api/v1/assessments/current/submit/route";
import { POST as pay } from "@/app/api/v1/pay/route";
import { POST as createSession } from "@/app/api/v1/sessions/route";
import { POST as createCheckout } from "@/app/api/v1/subscriptions/checkout/route";
import type {
  AssessmentState,
  CheckoutView,
  PayView,
  ResultView,
  SessionInfo,
} from "@/domain/contracts";
import type { StepKey } from "@/domain/types";
import { SESSION_COOKIE } from "@/server/auth";
import { VALID_STEPS } from "./fixtures";

export const BASE_URL = "http://localhost:3000";

export type RequestOptions = {
  rawBody?: string;
  body?: unknown;
  headers?: Record<string, string>;
  origin?: string;
};

export type ApiResult<T> = {
  status: number;
  body: T;
  headers: Headers;
  setCookie: string | null;
};

export type ErrorBody = {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
};

type Success<T> = { data: T };

export class ApiClient {
  cookie: string | undefined;

  constructor(cookie?: string) {
    this.cookie = cookie;
  }

  private makeRequest(
    url: string,
    method: string,
    json: unknown,
    options: RequestOptions | undefined,
    withBody = true,
  ): NextRequest {
    const headers = new Headers(options?.headers);
    if (this.cookie && !headers.has("cookie")) {
      headers.set("cookie", `${SESSION_COOKIE}=${this.cookie}`);
    }
    if (options?.origin) headers.set("origin", options.origin);

    let body: string | undefined;
    if (options?.rawBody !== undefined) {
      body = options.rawBody;
    } else if (withBody) {
      body = JSON.stringify(json);
      if (!headers.has("content-type")) {
        headers.set("content-type", "application/json");
      }
    }

    return new NextRequest(`${BASE_URL}${url}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body }),
    });
  }

  private async finish<T>(response: Response): Promise<ApiResult<T>> {
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) {
      const match = new RegExp(`(?:^|,\\s*)${SESSION_COOKIE}=([^;]+)`).exec(setCookie);
      if (match?.[1]) this.cookie = match[1];
    }
    return {
      status: response.status,
      body: (await response.json()) as T,
      headers: response.headers,
      setCookie,
    };
  }

  async startSession(
    options?: RequestOptions,
  ): Promise<ApiResult<Success<{ session: SessionInfo; assessment: AssessmentState }> | ErrorBody>> {
    const request = this.makeRequest("/api/v1/sessions", "POST", undefined, options, false);
    return this.finish(await createSession(request));
  }

  async getCurrent(): Promise<ApiResult<Success<{ assessment: AssessmentState }> | ErrorBody>> {
    const request = this.makeRequest("/api/v1/assessments/current", "GET", undefined, undefined, false);
    return this.finish(await getCurrentAssessment(request));
  }

  async putStep(
    step: StepKey,
    data: Record<string, unknown>,
    expectedVersion: number,
    options?: RequestOptions,
  ): Promise<ApiResult<Success<{ assessment: AssessmentState; changed: boolean }> | ErrorBody>> {
    const payload = { data, expectedVersion };
    const request = this.makeRequest(
      `/api/v1/assessments/current/steps/${step}`,
      "PUT",
      payload,
      options,
    );
    return this.finish(
      await putStep(request, { params: Promise.resolve({ step }) }),
    );
  }

  async submit(
    expectedVersion: number,
    options?: RequestOptions,
  ): Promise<ApiResult<Success<{ assessment: AssessmentState }> | ErrorBody>> {
    const request = this.makeRequest(
      "/api/v1/assessments/current/submit",
      "POST",
      { expectedVersion },
      options,
    );
    return this.finish(await submitAssessment(request));
  }

  async getResult(): Promise<ApiResult<Success<ResultView> | ErrorBody>> {
    const request = this.makeRequest("/api/v1/assessments/current/result", "GET", undefined, undefined, false);
    return this.finish(await getResult(request));
  }

  async checkout(
    planCode = "premium_30d",
    options?: RequestOptions,
  ): Promise<ApiResult<Success<CheckoutView> | ErrorBody>> {
    const request = this.makeRequest(
      "/api/v1/subscriptions/checkout",
      "POST",
      { planCode },
      options,
    );
    return this.finish(await createCheckout(request));
  }

  async pay(
    paymentId: string,
    options?: RequestOptions,
  ): Promise<ApiResult<Success<PayView> | ErrorBody>> {
    const request = this.makeRequest("/api/v1/pay", "POST", { paymentId }, options);
    return this.finish(await pay(request));
  }
}

export class UnauthenticatedClient extends ApiClient {
  constructor() {
    super(undefined);
    this.cookie = undefined;
  }
}

export function successData<T>(body: Success<T> | ErrorBody): T {
  if ("error" in body) {
    throw new Error(`Expected success but received ${body.error.code}: ${body.error.message}`);
  }
  return body.data;
}

export function errorBody(body: unknown): ErrorBody["error"] {
  if (!body || typeof body !== "object" || !("error" in body)) {
    throw new Error(`Expected error body, received ${JSON.stringify(body)}`);
  }
  return (body as ErrorBody).error;
}

export async function startSession(client: ApiClient): Promise<AssessmentState> {
  const response = await client.startSession();
  if (response.status !== 201) {
    throw new Error(`Session creation failed with ${response.status}`);
  }
  return successData(response.body).assessment;
}

export async function fillValidSteps(
  client: ApiClient,
): Promise<{ assessment: AssessmentState; version: number }> {
  let version = 0;
  let assessment: AssessmentState | null = null;
  for (const item of VALID_STEPS) {
    const response = await client.putStep(
      item.step,
      item.data as Record<string, unknown>,
      version,
    );
    if (response.status !== 200) {
      throw new Error(
        `Step ${item.step} failed with ${response.status}: ${JSON.stringify(response.body)}`,
      );
    }
    const data = successData(response.body);
    assessment = data.assessment;
    version = data.assessment.version;
  }
  if (!assessment) throw new Error("No steps were saved");
  return { assessment, version };
}

export async function completeValidAssessment(
  client: ApiClient,
): Promise<AssessmentState> {
  const { version } = await fillValidSteps(client);
  const submitted = await client.submit(version);
  if (submitted.status !== 200) {
    throw new Error(
      `Submit failed with ${submitted.status}: ${JSON.stringify(submitted.body)}`,
    );
  }
  return successData(submitted.body).assessment;
}
