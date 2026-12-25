import { describe, expect, it } from "vitest";

import {
  checkoutRequestSchema,
  parseStepRequest,
  payRequestSchema,
  stepDataSchemas,
  submitRequestSchema,
} from "@/domain/schemas";

describe("step input schemas", () => {
  it("accepts the inclusive field boundaries", () => {
    expect(stepDataSchemas.age.parse({ ageYears: 18 })).toEqual({ ageYears: 18 });
    expect(stepDataSchemas.age.parse({ ageYears: 100 })).toEqual({ ageYears: 100 });
    expect(stepDataSchemas.height.parse({ heightCm: 100 })).toEqual({ heightCm: 100 });
    expect(stepDataSchemas.height.parse({ heightCm: 250 })).toEqual({ heightCm: 250 });
    expect(stepDataSchemas.weight.parse({ weightKg: 25 })).toEqual({ weightKg: 25 });
    expect(stepDataSchemas.weight.parse({ weightKg: 350 })).toEqual({ weightKg: 350 });
    expect(stepDataSchemas.activity.parse({ exerciseDaysPerWeek: 0 })).toEqual({
      exerciseDaysPerWeek: 0,
    });
    expect(stepDataSchemas.activity.parse({ exerciseDaysPerWeek: 7 })).toEqual({
      exerciseDaysPerWeek: 7,
    });
  });

  it.each([
    ["age", { ageYears: 17 }],
    ["age", { ageYears: 101 }],
    ["age", { ageYears: 30.5 }],
    ["age", { ageYears: "30" }],
    ["height", { heightCm: 99.9 }],
    ["height", { heightCm: 250.1 }],
    ["height", { heightCm: 170.05 }],
    ["height", { heightCm: Number.NaN }],
    ["height", { heightCm: Number.POSITIVE_INFINITY }],
    ["weight", { weightKg: 24.9 }],
    ["weight", { weightKg: 350.1 }],
    ["weight", { weightKg: "65" }],
    ["target-weight", { targetWeightKg: 24.9 }],
    ["activity", { exerciseDaysPerWeek: -1 }],
    ["activity", { exerciseDaysPerWeek: 8 }],
    ["activity", { exerciseDaysPerWeek: 2.5 }],
    ["activity", { exerciseDaysPerWeek: null }],
  ])("rejects invalid %s payload %j", (step, payload) => {
    const schema = stepDataSchemas[step as keyof typeof stepDataSchemas];
    expect(schema.safeParse(payload).success).toBe(false);
  });

  it("rejects unknown fields, prototype keys, and wrong enum values", () => {
    expect(stepDataSchemas.gender.safeParse({ gender: "female" }).success).toBe(true);
    expect(stepDataSchemas.gender.safeParse({ gender: "other" }).success).toBe(false);
    expect(
      stepDataSchemas.gender.safeParse({ gender: "female", extra: true }).success,
    ).toBe(false);
    expect(
      JSON.parse('{"gender":"female","__proto__":{"polluted":true}}') as unknown,
    ).toBeTruthy();
    expect(
      stepDataSchemas.gender.safeParse(
        JSON.parse('{"gender":"female","__proto__":{"polluted":true}}'),
      ).success,
    ).toBe(false);
    expect(stepDataSchemas.goal.safeParse({ goal: "lose weight" }).success).toBe(false);
  });

  it("normalizes a valid one-decimal value to the canonical number", () => {
    expect(stepDataSchemas.height.parse({ heightCm: 170.1 })).toEqual({ heightCm: 170.1 });
    expect(stepDataSchemas.height.parse({ heightCm: 170 })).toEqual({ heightCm: 170 });
  });
});

describe("request envelopes", () => {
  it("requires a non-negative integer expectedVersion", () => {
    expect(submitRequestSchema.safeParse({ expectedVersion: 0 }).success).toBe(true);
    expect(submitRequestSchema.safeParse({ expectedVersion: 7 }).success).toBe(true);
    expect(submitRequestSchema.safeParse({ expectedVersion: -1 }).success).toBe(false);
    expect(submitRequestSchema.safeParse({ expectedVersion: 1.5 }).success).toBe(false);
    expect(submitRequestSchema.safeParse({ expectedVersion: "1" }).success).toBe(false);
  });

  it("validates checkout plan codes and payment IDs", () => {
    expect(checkoutRequestSchema.safeParse({ planCode: "premium_30d" }).success).toBe(true);
    expect(checkoutRequestSchema.safeParse({ planCode: "premium_365d" }).success).toBe(false);
    expect(checkoutRequestSchema.safeParse({ planCode: "premium_30d", amountCents: 1 }).success).toBe(false);
    expect(
      payRequestSchema.safeParse({
        paymentId: "00000000-0000-4000-8000-000000000000",
      }).success,
    ).toBe(true);
    expect(payRequestSchema.safeParse({ paymentId: "../../etc/passwd" }).success).toBe(false);
    expect(
      payRequestSchema.safeParse({
        paymentId: "00000000-0000-4000-8000-000000000000",
        status: "succeeded",
      }).success,
    ).toBe(false);
  });

  it("parses a step envelope strictly", () => {
    const parsed = parseStepRequest("height", {
      data: { heightCm: 170.1 },
      expectedVersion: 3,
    });
    expect(parsed).toEqual({
      step: "height",
      data: { heightCm: 170.1 },
      expectedVersion: 3,
    });
    expect(() =>
      parseStepRequest("height", {
        data: { heightCm: 170.1 },
        expectedVersion: 3,
        unexpected: true,
      }),
    ).toThrow();
  });
});
