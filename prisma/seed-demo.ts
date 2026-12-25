import "dotenv/config";

import { PrismaClient } from "@prisma/client";

import { calculateHealthPlan } from "../src/domain/algorithm";
import type { AssessmentAnswers } from "../src/domain/types";

const prisma = new PrismaClient();
const DAY_MS = 24 * 60 * 60 * 1000;

// These two session tokens are intentionally public demo credentials listed in
// README. They identify synthetic users created by this script; do not reuse
// these values in a real deployment.
const PAID_TOKEN =
  process.env.DEMO_PAID_SESSION_TOKEN ??
  "paid_qwU119z3FvWAdMBHjsWg7bvgA6vKWAW_1V-V2hoUA2U";
const UNPAID_TOKEN =
  process.env.DEMO_UNPAID_SESSION_TOKEN ??
  "unpaid_KVJ_LZ2fKHGZgIEOUtdKy-NHqypZ-OJAN2qjj7ZBKbE";

const SAMPLE_ANSWERS: AssessmentAnswers = {
  gender: "female",
  goal: "lose_weight",
  ageYears: 30,
  heightCm: 165,
  weightKg: 65,
  targetWeightKg: 58,
  exerciseDaysPerWeek: 3,
};

async function main() {
  const { createHash } = await import("node:crypto");
  const hash = (token: string) =>
    createHash("sha256").update(token, "utf8").digest("hex");
  const hashes = [hash(PAID_TOKEN), hash(UNPAID_TOKEN)];

  const existing = await prisma.authSession.findMany({
    where: { tokenHash: { in: hashes } },
    select: { userId: true },
  });
  if (existing.length > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: existing.map((session) => session.userId) } },
    });
  }

  const now = new Date();
  const calculation = calculateHealthPlan(
    SAMPLE_ANSWERS,
    now.toISOString().slice(0, 10),
  );
  const expiresAt = new Date(now.getTime() + 3650 * DAY_MS);

  async function createFixture(token: string, paid: boolean) {
    const user = await prisma.user.create({ data: {} });
    await prisma.authSession.create({
      data: {
        userId: user.id,
        tokenHash: hash(token),
        expiresAt,
      },
    });

    await prisma.assessment.create({
      data: {
        userId: user.id,
        status: "completed",
        revision: 8,
        ...SAMPLE_ANSWERS,
        completedAt: now,
        result: {
          create: {
            algorithmVersion: calculation.algorithmVersion,
            bmi: calculation.bmi,
            bmiCategory: calculation.bmiCategory,
            bmrKcal: calculation.bmrKcal,
            tdeeKcal: calculation.tdeeKcal,
            dailyCalorieTarget: calculation.dailyCalorieTarget,
            targetDate: calculation.targetDate
              ? new Date(`${calculation.targetDate}T00:00:00.000Z`)
              : null,
            estimatedWeeks: calculation.estimatedWeeks,
            weeklyRateKg: calculation.weeklyRateKg,
            projection: calculation.projection,
            planFlags: calculation.planFlags,
            computedAt: now,
          },
        },
      },
    });

    if (paid) {
      const subscription = await prisma.subscription.create({
        data: {
          userId: user.id,
          planCode: "premium_30d",
          status: "active",
          currentPeriodStart: now,
          // This synthetic reviewer fixture stays active for a year so the
          // paid demo does not expire while the submission is being reviewed.
          currentPeriodEnd: new Date(now.getTime() + 365 * DAY_MS),
        },
      });
      await prisma.payment.create({
        data: {
          subscriptionId: subscription.id,
          amountCents: 3900,
          currency: "CNY",
          status: "succeeded",
          provider: "mock",
          paidAt: now,
        },
      });
    }
  }

  await createFixture(PAID_TOKEN, true);
  await createFixture(UNPAID_TOKEN, false);

  console.log("Demo fixtures created.");
  console.log(`Paid session cookie:   ch_session=${PAID_TOKEN}`);
  console.log(`Unpaid session cookie: ch_session=${UNPAID_TOKEN}`);
  console.log(`Target date for this demo run: ${calculation.targetDate ?? "n/a"}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
