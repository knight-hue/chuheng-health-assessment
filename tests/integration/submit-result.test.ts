import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/server/db";
import {
  ApiClient,
  completeValidAssessment,
  errorBody,
  fillValidSteps,
  startSession,
  successData,
} from "../helpers/api";
import { resetDatabase } from "../helpers/db";

const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  await resetDatabase();
});

function collectKeys(value: unknown, keys: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, keys);
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      keys.push(key);
      collectKeys(child, keys);
    }
  }
  return keys;
}

async function createActiveSubscription(userId: string, endOffsetMs = DAY_MS) {
  const now = new Date();
  return prisma.subscription.create({
    data: {
      userId,
      planCode: "premium_30d",
      status: "active",
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + endOffsetMs),
    },
  });
}

describe("assessment submission", () => {
  it("rejects an incomplete draft and does not persist a result", async () => {
    const client = new ApiClient();
    await startSession(client);
    await client.putStep("gender", { gender: "female" }, 0);
    await client.putStep("goal", { goal: "lose_weight" }, 1);

    const response = await client.submit(2);
    expect(response.status).toBe(409);
    const error = errorBody(response.body);
    expect(error.code).toBe("ASSESSMENT_INCOMPLETE");
    expect(error.details).toMatchObject({
      missingSteps: ["age", "height", "weight", "target-weight", "activity"],
      nextStep: "age",
    });
    expect(await prisma.assessmentResult.count()).toBe(0);
    expect((await prisma.assessment.findFirst())?.status).toBe("draft");
  });

  it("rejects a stale submit with a version conflict while still a draft", async () => {
    const client = new ApiClient();
    await startSession(client);
    const { version } = await fillValidSteps(client);

    const stale = await client.submit(version - 1);
    expect(stale.status).toBe(409);
    expect(errorBody(stale.body)).toMatchObject({
      code: "VERSION_CONFLICT",
      details: { currentVersion: version },
    });
    expect(await prisma.assessmentResult.count()).toBe(0);
    const stored = await prisma.assessment.findFirst();
    expect(stored?.status).toBe("draft");
    expect(stored?.revision).toBe(version);
  });

  it("persists a complete result snapshot and returns the preview to a non-member", async () => {
    const client = new ApiClient();
    await startSession(client);
    const completed = await completeValidAssessment(client);

    expect(completed.status).toBe("completed");
    expect(completed.version).toBe(8);
    expect(completed.resultAvailable).toBe(true);
    expect(completed.completedAt).not.toBeNull();
    expect(completed.progress.nextStep).toBeNull();
    expect(completed.progress.canSubmit).toBe(false);

    const stored = await prisma.assessment.findFirst({
      include: { result: true },
    });
    expect(stored?.status).toBe("completed");
    expect(stored?.result).not.toBeNull();
    expect(stored?.result).toMatchObject({
      algorithmVersion: "2026.1",
      bmiCategory: "normal",
      bmrKcal: 1370,
      tdeeKcal: 2120,
      dailyCalorieTarget: 1700,
      estimatedWeeks: 19,
      planFlags: [],
    });
    expect(Number(stored?.result?.bmi)).toBe(23.88);
    expect(Number(stored?.result?.weeklyRateKg)).toBe(0.38);
    expect(stored?.result?.targetDate).toBeInstanceOf(Date);
    const persistedTargetDate = stored?.result?.targetDate
      ?.toISOString()
      .slice(0, 10);
    expect(persistedTargetDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((stored?.result?.projection as unknown[]).length).toBe(13);

    const resultResponse = await client.getResult();
    expect(resultResponse.status).toBe(200);
    expect(resultResponse.headers.get("cache-control")).toContain("no-store");
    const view = successData(resultResponse.body);
    expect(view.tier).toBe("preview");
    expect(view.summary).toMatchObject({
      bmi: 23.88,
      bmiCategory: "normal",
      dailyCalorieRangeKcal: { min: 1600, max: 1800 },
    });
    expect(collectKeys(view)).not.toEqual(
      expect.arrayContaining(["details", "targetDate", "projection"]),
    );
    if (view.tier === "preview") {
      expect(view.paywall).toMatchObject({
        planCode: "premium_30d",
        price: { amountCents: 3900, currency: "CNY" },
      });
      expect(JSON.stringify(view)).not.toContain(persistedTargetDate ?? "never");
      expect(JSON.stringify(view)).not.toContain('"projection"');
      expect(JSON.stringify(view)).not.toContain('"bmrKcal"');
    }
  });

  it("is idempotent on repeated submit and does not compute a second result", async () => {
    const client = new ApiClient();
    await startSession(client);
    const first = await completeValidAssessment(client);

    const secondResponse = await client.submit(7);
    expect(secondResponse.status).toBe(200);
    const second = successData(secondResponse.body).assessment;
    expect(second.id).toBe(first.id);
    expect(second.status).toBe("completed");
    expect(second.version).toBe(first.version);
    expect(await prisma.assessmentResult.count()).toBe(1);
  });

  it("requires authentication and a completed assessment for the result endpoint", async () => {
    const anonymous = new ApiClient();
    expect((await anonymous.getResult()).status).toBe(401);

    const client = new ApiClient();
    await startSession(client);
    const before = await client.getResult();
    expect(before.status).toBe(409);
    expect(errorBody(before.body).code).toBe("ASSESSMENT_NOT_COMPLETED");
    expect((await client.getCurrent()).status).toBe(200);
  });

  it("keeps premium fields absent for non-members and re-checks entitlement on every read", async () => {
    const client = new ApiClient();
    await startSession(client);
    await completeValidAssessment(client);
    const user = await prisma.user.findFirstOrThrow();

    const preview = successData((await client.getResult()).body);
    expect(preview.tier).toBe("preview");
    expect("details" in preview).toBe(false);

    const subscription = await createActiveSubscription(user.id);

    const premiumResponse = await client.getResult();
    expect(premiumResponse.status).toBe(200);
    const premium = successData(premiumResponse.body);
    expect(premium.tier).toBe("premium");
    if (premium.tier !== "premium") throw new Error("Expected premium view");
    expect(premium.details).toMatchObject({
      dailyCalorieTargetKcal: 1700,
      bmrKcal: 1370,
      tdeeKcal: 2120,
      targetWeightKg: 58,
      estimatedWeeks: 19,
      weeklyRateKg: 0.38,
      planFlags: [],
      algorithmVersion: "2026.1",
    });
    expect(premium.details.targetDate).not.toBeNull();
    expect(premium.details.projection).toHaveLength(13);
    expect("paywall" in premium).toBe(false);

    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        currentPeriodStart: new Date(Date.now() - 31 * DAY_MS),
        currentPeriodEnd: new Date(Date.now() - DAY_MS),
      },
    });
    const expired = successData((await client.getResult()).body);
    expect(expired.tier).toBe("preview");
    expect("details" in expired).toBe(false);

    await prisma.subscription.update({
      where: { id: subscription.id },
      data: { status: "canceled", currentPeriodEnd: new Date(Date.now() + DAY_MS) },
    });
    expect(successData((await client.getResult()).body).tier).toBe("preview");

    await prisma.subscription.update({
      where: { id: subscription.id },
      data: { status: "pending" },
    });
    expect(successData((await client.getResult()).body).tier).toBe("preview");
  });

  it("does not offer a paid plan when no safe calorie plan can be calculated", async () => {
    const client = new ApiClient();
    await startSession(client);

    const steps = [
      { step: "gender", data: { gender: "female" } },
      { step: "goal", data: { goal: "lose_weight" } },
      { step: "age", data: { ageYears: 65 } },
      { step: "height", data: { heightCm: 160 } },
      { step: "weight", data: { weightKg: 48.5 } },
      { step: "target-weight", data: { targetWeightKg: 47.5 } },
      { step: "activity", data: { exerciseDaysPerWeek: 0 } },
    ] as const;
    let version = 0;
    for (const item of steps) {
      const saved = await client.putStep(
        item.step,
        item.data as Record<string, unknown>,
        version,
      );
      expect(saved.status).toBe(200);
      version = successData(saved.body).assessment.version;
    }
    const submitted = await client.submit(version);
    expect(submitted.status).toBe(200);

    const result = successData((await client.getResult()).body);
    expect(result.tier).toBe("preview");
    expect(result.summary.dailyCalorieRangeKcal).toBeNull();

    const storedResult = await prisma.assessmentResult.findFirstOrThrow();
    expect(storedResult.dailyCalorieTarget).toBeNull();
    expect(storedResult.targetDate).toBeNull();
    expect(storedResult.planFlags).toEqual(
      expect.arrayContaining(["CALORIE_FLOOR_APPLIED", "NO_SAFE_DEFICIT"]),
    );

    const checkout = await client.checkout();
    expect(checkout.status).toBe(409);
    expect(errorBody(checkout.body).code).toBe("PLAN_NOT_AVAILABLE");
    expect(await prisma.payment.count()).toBe(0);
  });
});
