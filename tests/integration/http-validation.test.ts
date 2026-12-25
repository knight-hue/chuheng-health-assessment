import { beforeEach, describe, expect, it } from "vitest";

import type { StepKey } from "@/domain/types";
import { prisma } from "@/server/db";
import {
  ApiClient,
  errorBody,
  startSession,
} from "../helpers/api";
import { resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

const JSON_HEADERS = { "content-type": "application/json" };

async function sessionClient(): Promise<ApiClient> {
  const client = new ApiClient();
  await startSession(client);
  return client;
}

describe("HTTP boundary validation", () => {
  it("rejects malformed JSON, unsupported media types, and empty bodies", async () => {
    const client = await sessionClient();

    const malformed = await client.putStep("gender", {}, 0, {
      rawBody: '{"data":{"gender":"female"},"expectedVersion":0',
      headers: JSON_HEADERS,
    });
    expect(malformed.status).toBe(400);
    expect(errorBody(malformed.body).code).toBe("INVALID_JSON");

    const wrongType = await client.putStep("gender", {}, 0, {
      rawBody: JSON.stringify({ data: { gender: "female" }, expectedVersion: 0 }),
      headers: { "content-type": "text/plain" },
    });
    expect(wrongType.status).toBe(415);
    expect(errorBody(wrongType.body).code).toBe("UNSUPPORTED_MEDIA_TYPE");

    const empty = await client.putStep("gender", {}, 0, { rawBody: "" });
    expect(empty.status).toBe(415);

    const submitEmpty = await client.submit(0, {
      rawBody: "",
      headers: JSON_HEADERS,
    });
    expect(submitEmpty.status).toBe(400);
    expect(errorBody(submitEmpty.body).code).toBe("INVALID_JSON");
  });

  it("rejects oversized bodies before parsing them", async () => {
    const client = await sessionClient();
    const huge = JSON.stringify({
      data: { gender: "female" },
      expectedVersion: 0,
      padding: "a".repeat(20_000),
    });
    const response = await client.putStep("gender", {}, 0, {
      rawBody: huge,
      headers: JSON_HEADERS,
    });
    expect(response.status).toBe(413);
    expect(errorBody(response.body).code).toBe("PAYLOAD_TOO_LARGE");
    expect((await prisma.assessment.findFirstOrThrow()).revision).toBe(0);
  });

  it("rejects an untrusted Origin header but accepts the app origin", async () => {
    const client = await sessionClient();
    const blocked = await client.putStep("gender", { gender: "female" }, 0, {
      origin: "https://evil.example",
    });
    expect(blocked.status).toBe(403);
    expect(errorBody(blocked.body).code).toBe("ORIGIN_NOT_ALLOWED");
    expect((await prisma.assessment.findFirstOrThrow()).revision).toBe(0);

    const accepted = await client.putStep("gender", { gender: "female" }, 0, {
      origin: "http://localhost:3000",
      headers: { "content-type": "application/json; charset=utf-8" },
    });
    expect(accepted.status).toBe(200);
  });

  it("accepts the deployment's own Vercel preview origin", async () => {
    const client = await sessionClient();
    const previous = process.env.VERCEL_URL;
    process.env.VERCEL_URL = "preview-branch.vercel.app";
    try {
      const response = await client.putStep("gender", { gender: "female" }, 0, {
        origin: "https://preview-branch.vercel.app",
      });
      expect(response.status).toBe(200);
    } finally {
      if (previous === undefined) delete process.env.VERCEL_URL;
      else process.env.VERCEL_URL = previous;
    }
  });

  it("rejects unknown step paths and malformed step names", async () => {
    const client = await sessionClient();
    const unknown = await client.putStep(
      "unknown" as StepKey,
      { anything: true },
      0,
    );
    expect(unknown.status).toBe(404);
    expect(errorBody(unknown.body).code).toBe("STEP_NOT_FOUND");

    const traversal = await client.putStep(
      "../../sessions" as StepKey,
      { anything: true },
      0,
    );
    expect(traversal.status).toBe(404);
  });

  it("rejects every malformed field shape, out-of-range number and injection string", async () => {
    const client = await sessionClient();

    const invalidRequests: Array<{
      step: StepKey;
      data: Record<string, unknown>;
      version: number;
    }> = [
      { step: "gender", data: { gender: "<script>alert(1)</script>" }, version: 0 },
      { step: "goal", data: { goal: "lose'; DROP TABLE users; --" }, version: 0 },
      { step: "age", data: { ageYears: 17 }, version: 0 },
      { step: "age", data: { ageYears: 101 }, version: 0 },
      { step: "age", data: { ageYears: 30.5 }, version: 0 },
      { step: "age", data: { ageYears: "30" }, version: 0 },
      { step: "age", data: { ageYears: 30, extra: true }, version: 0 },
      { step: "height", data: { heightCm: 99.9 }, version: 0 },
      { step: "height", data: { heightCm: 250.1 }, version: 0 },
      { step: "height", data: { heightCm: 170.05 }, version: 0 },
      { step: "height", data: { heightCm: "170" }, version: 0 },
      { step: "height", data: { heightCm: null }, version: 0 },
      { step: "weight", data: { weightKg: 24.9 }, version: 0 },
      { step: "weight", data: { weightKg: 350.1 }, version: 0 },
      { step: "weight", data: { weightKg: [65] }, version: 0 },
      { step: "activity", data: { exerciseDaysPerWeek: -1 }, version: 0 },
      { step: "activity", data: { exerciseDaysPerWeek: 8 }, version: 0 },
      { step: "activity", data: { exerciseDaysPerWeek: 2.5 }, version: 0 },
      { step: "gender", data: { gender: "female" }, version: -1 },
    ];

    for (const invalid of invalidRequests) {
      const response = await client.putStep(
        invalid.step,
        invalid.data,
        invalid.version,
      );
      expect(
        response.status,
        `${invalid.step} ${JSON.stringify(invalid.data)}`,
      ).toBe(422);
      expect(errorBody(response.body).code).toBe("VALIDATION_ERROR");
    }

    const missingEnvelope = await client.putStep("gender", {}, 0, {
      rawBody: JSON.stringify({ data: { gender: "female" } }),
      headers: JSON_HEADERS,
    });
    expect(missingEnvelope.status).toBe(422);

    expect(await prisma.assessment.findFirstOrThrow()).toMatchObject({
      revision: 0,
      gender: null,
      goal: null,
      ageYears: null,
    });
    expect(await prisma.user.count()).toBe(1);
  });

  it("rejects JSON numeric overflow, null, arrays and prototype pollution keys", async () => {
    const client = await sessionClient();

    const overflow = await client.putStep("height", {}, 0, {
      rawBody: '{"data":{"heightCm":1e400},"expectedVersion":0}',
      headers: JSON_HEADERS,
    });
    expect(overflow.status).toBe(422);

    const nullBody = await client.putStep("height", {}, 0, {
      rawBody: "null",
      headers: JSON_HEADERS,
    });
    expect(nullBody.status).toBe(422);

    const arrayBody = await client.putStep("height", {}, 0, {
      rawBody: "[]",
      headers: JSON_HEADERS,
    });
    expect(arrayBody.status).toBe(422);

    const polluted = await client.putStep("gender", {}, 0, {
      rawBody:
        '{"data":{"gender":"female","__proto__":{"polluted":true}},"expectedVersion":0}',
      headers: JSON_HEADERS,
    });
    expect(polluted.status).toBe(422);
    expect((await prisma.assessment.findFirstOrThrow()).revision).toBe(0);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("does not read or validate request bodies before authentication", async () => {
    const anonymous = new ApiClient();
    const response = await anonymous.putStep("gender", {}, 0, {
      rawBody: "not-json",
      headers: { "content-type": "text/plain" },
    });
    expect(response.status).toBe(401);
    expect(errorBody(response.body).code).toBe("UNAUTHENTICATED");
  });
});
