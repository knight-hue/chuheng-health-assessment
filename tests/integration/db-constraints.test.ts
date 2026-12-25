import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/server/db";
import {
  ApiClient,
  completeValidAssessment,
  successData,
} from "../helpers/api";
import { resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

async function bareSession(): Promise<{
  client: ApiClient;
  userId: string;
  assessmentId: string;
}> {
  const client = new ApiClient();
  const created = successData((await client.startSession()).body);
  const session = await prisma.authSession.findFirstOrThrow();
  return {
    client,
    userId: session.userId,
    assessmentId: created.assessment.id,
  };
}

describe("database-level defensive constraints", () => {
  it("believes in the database, not only the API: rejects out-of-range answers and incomplete completed rows", async () => {
    const { assessmentId } = await bareSession();

    await expect(
      prisma.assessment.update({
        where: { id: assessmentId },
        data: { ageYears: 101 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.assessment.update({
        where: { id: assessmentId },
        data: { ageYears: 17 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.assessment.update({
        where: { id: assessmentId },
        data: { heightCm: 250.1 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.assessment.update({
        where: { id: assessmentId },
        data: {
          status: "completed",
          completedAt: new Date(),
        },
      }),
    ).rejects.toThrow();

    expect((await prisma.assessment.findUniqueOrThrow({ where: { id: assessmentId } })).status).toBe(
      "draft",
    );
  });

  it("enforces one draft per user and one pending payment per subscription in the database", async () => {
    const { client, userId, assessmentId } = await bareSession();

    await expect(
      prisma.assessment.create({ data: { userId } }),
    ).rejects.toThrow();
    expect(
      await prisma.assessment.count({ where: { userId, status: "draft" } }),
    ).toBe(1);
    expect(
      await prisma.assessment.findUniqueOrThrow({ where: { id: assessmentId } }),
    ).toBeTruthy();

    await completeValidAssessment(client);
    const order = successData((await client.checkout()).body);
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: order.paymentId },
    });

    await expect(
      prisma.payment.create({
        data: {
          subscriptionId: payment.subscriptionId,
          amountCents: 3900,
          currency: "CNY",
          status: "pending",
          provider: "mock",
        },
      }),
    ).rejects.toThrow();
  });

  it("enforces unique session token hashes, payment invariants, and subscription period invariants", async () => {
    const { client, userId } = await bareSession();
    const firstSession = await prisma.authSession.findFirstOrThrow();
    const secondUser = await prisma.user.create({ data: {} });

    await expect(
      prisma.authSession.create({
        data: {
          userId: secondUser.id,
          tokenHash: firstSession.tokenHash,
          expiresAt: new Date(Date.now() + 60_000),
        },
      }),
    ).rejects.toThrow();

    await completeValidAssessment(client);
    const order = successData((await client.checkout()).body);
    const subscription = await prisma.subscription.findFirstOrThrow({ where: { userId } });
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: order.paymentId } });

    await expect(
      prisma.subscription.update({
        where: { id: subscription.id },
        data: { status: "active", currentPeriodStart: null, currentPeriodEnd: null },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.payment.update({
        where: { id: payment.id },
        data: { amountCents: -1 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.payment.update({
        where: { id: payment.id },
        data: { currency: "usd" },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.payment.update({
        where: { id: payment.id },
        data: { status: "succeeded" },
      }),
    ).rejects.toThrow();

    expect(await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).toMatchObject({
      status: "pending",
      amountCents: 3900,
      currency: "CNY",
    });
  });
});
