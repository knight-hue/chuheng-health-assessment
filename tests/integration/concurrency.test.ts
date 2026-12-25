import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/server/db";
import {
  ApiClient,
  completeValidAssessment,
  fillValidSteps,
  startSession,
  successData,
} from "../helpers/api";
import { resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

describe("concurrent writes", () => {
  it("lets exactly one of two conflicting step writes win", async () => {
    const client = new ApiClient();
    await startSession(client);

    const [female, male] = await Promise.all([
      client.putStep("gender", { gender: "female" }, 0),
      client.putStep("gender", { gender: "male" }, 0),
    ]);

    expect([female.status, male.status].sort()).toEqual([200, 409]);
    expect(await prisma.assessment.count()).toBe(1);
    const stored = await prisma.assessment.findFirstOrThrow();
    expect(stored.revision).toBe(1);
    expect(["female", "male"]).toContain(stored.gender);
  });

  it("accepts concurrent identical writes idempotently with one revision increment", async () => {
    const client = new ApiClient();
    await startSession(client);

    const responses = await Promise.all([
      client.putStep("gender", { gender: "female" }, 0),
      client.putStep("gender", { gender: "female" }, 0),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(responses.map((response) => successData(response.body).changed).sort()).toEqual([
      false,
      true,
    ]);
    const stored = await prisma.assessment.findFirstOrThrow();
    expect(stored.gender).toBe("female");
    expect(stored.revision).toBe(1);
  });

  it("serializes concurrent submit calls into one persisted result", async () => {
    const client = new ApiClient();
    await startSession(client);
    const { version } = await fillValidSteps(client);

    const responses = await Promise.all([
      client.submit(version),
      client.submit(version),
    ]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(
      responses.map((response) => successData(response.body).assessment.status),
    ).toEqual(["completed", "completed"]);
    expect(await prisma.assessmentResult.count()).toBe(1);
    expect(await prisma.assessment.count()).toBe(1);
  });

  it("creates only one pending payment for concurrent checkouts", async () => {
    const client = new ApiClient();
    await startSession(client);
    await completeValidAssessment(client);

    const responses = await Promise.all([
      client.checkout(),
      client.checkout(),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
    const ids = responses.map((response) => successData(response.body).paymentId);
    expect(new Set(ids).size).toBe(1);
    expect(await prisma.payment.count()).toBe(1);
    expect(await prisma.subscription.count()).toBe(1);
  });

  it("activates a subscription exactly once for concurrent pay calls", async () => {
    const client = new ApiClient();
    await startSession(client);
    await completeValidAssessment(client);
    const order = successData((await client.checkout()).body);

    const responses = await Promise.all([
      client.pay(order.paymentId),
      client.pay(order.paymentId),
    ]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    const paid = responses.map((response) => successData(response.body));
    expect(paid.map((response) => response.alreadyPaid).sort()).toEqual([
      false,
      true,
    ]);
    expect(new Set(paid.map((response) => response.subscription.currentPeriodEnd)).size).toBe(1);

    const subscription = await prisma.subscription.findFirstOrThrow();
    expect(subscription.status).toBe("active");
    expect(await prisma.payment.count({ where: { status: "succeeded" } })).toBe(1);
    expect(successData((await client.getResult()).body).tier).toBe("premium");
  });
});
