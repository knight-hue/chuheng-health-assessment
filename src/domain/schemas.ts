import { z } from "zod";

import {
  GENDERS,
  GOALS,
  type StepKey,
} from "./types";
import { PLAN_CODES } from "./plans";
import { LIMITS } from "./limits";

export { LIMITS };

const finiteNumber = z
  .number()
  .refine((value) => Number.isFinite(value), { message: "请输入有效数字" });

const integerInRange = (min: number, max: number) =>
  finiteNumber
    .refine((value) => Number.isInteger(value), { message: "请输入整数" })
    .refine((value) => value >= min && value <= max, {
      message: `请输入 ${min}–${max} 之间的数值`,
    });

const oneDecimalInRange = (min: number, max: number) =>
  finiteNumber
    .refine((value) => value >= min && value <= max, {
      message: `请输入 ${min}–${max} 之间的数值`,
    })
    .refine(
      (value) => Math.abs(Math.round(value * 10) / 10 - value) <= 1e-9,
      { message: "最多保留一位小数" },
    )
    .transform((value) => Math.round(value * 10) / 10);

const genderSchema = z.enum(GENDERS);
const goalSchema = z.enum(GOALS);

export const stepDataSchemas = {
  gender: z.strictObject({ gender: genderSchema }),
  goal: z.strictObject({ goal: goalSchema }),
  age: z.strictObject({
    ageYears: integerInRange(LIMITS.ageYears.min, LIMITS.ageYears.max),
  }),
  height: z.strictObject({
    heightCm: oneDecimalInRange(LIMITS.heightCm.min, LIMITS.heightCm.max),
  }),
  weight: z.strictObject({
    weightKg: oneDecimalInRange(LIMITS.weightKg.min, LIMITS.weightKg.max),
  }),
  "target-weight": z.strictObject({
    targetWeightKg: oneDecimalInRange(
      LIMITS.targetWeightKg.min,
      LIMITS.targetWeightKg.max,
    ),
  }),
  activity: z.strictObject({
    exerciseDaysPerWeek: integerInRange(
      LIMITS.exerciseDaysPerWeek.min,
      LIMITS.exerciseDaysPerWeek.max,
    ),
  }),
} as const;

export type StepPayloadMap = {
  [K in StepKey]: z.output<(typeof stepDataSchemas)[K]>;
};

export const versionSchema = finiteNumber
  .refine((value) => Number.isInteger(value), { message: "版本号必须是整数" })
  .refine((value) => value >= 0, { message: "版本号不能为负数" });

export type StepRequest<K extends StepKey = StepKey> = {
  step: K;
  data: StepPayloadMap[K];
  expectedVersion: number;
};

export function parseStepRequest<K extends StepKey>(
  step: K,
  input: unknown,
): StepRequest<K> {
  const schema = z.strictObject({
    data: stepDataSchemas[step],
    expectedVersion: versionSchema,
  });
  const parsed = schema.parse(input) as {
    data: StepPayloadMap[K];
    expectedVersion: number;
  };
  return { step, data: parsed.data, expectedVersion: parsed.expectedVersion };
}

export const submitRequestSchema = z.strictObject({
  expectedVersion: versionSchema,
});

export const checkoutRequestSchema = z.strictObject({
  planCode: z.enum(PLAN_CODES),
});

const uuidSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    { message: "必须是合法的 UUID" },
  );

export const payRequestSchema = z.strictObject({
  paymentId: uuidSchema,
});
