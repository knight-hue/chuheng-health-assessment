import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/server/db";
import {
  ApiClient,
  completeValidAssessment,
  errorBody,
  startSession,
  successData,
} from "../helpers/api";
import { resetDatabase } from "../helpers/db";

const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  await resetDatabase();
});

async function preparedClient(): Promise<ApiClient> {
  const client = new ApiClient();
  await startSession(client);
  await completeValidAssessment(client);
  return client;
}

const JSON_HEADERS = { "content-type": "application/json" };

describe("mock subscription checkout and payment", () => {
  it("completes the end-to-end loop: preview → checkout → /pay → premium, with DB state", async () => {
    const client = await preparedClient();
    const before = successData((await client.getResult()).body);
    expect(before.tier).toBe("preview");

    const checkout = await client.checkout();
    expect(checkout.status).toBe(201);
    const order = successData(checkout.body);
    expect(order).toMatchObject({
      planCode: "premium_30d",
      amount: { amountCents: 3900, currency: "CNY" },
      status: "pending",
    });

    const pendingRow = await prisma.subscription.findFirstOrThrow();
    expect(pendingRow.status).toBe("pending");
    expect(pendingRow.currentPeriodStart).toBeNull();
    expect(pendingRow.currentPeriodEnd).toBeNull();
    const pendingPayment = await prisma.payment.findFirstOrThrow();
    expect(pendingPayment.status).toBe("pending");
    expect(pendingPayment.amountCents).toBe(3900);
    expect(pendingPayment.currency).toBe("CNY");
    expect(pendingPayment.provider).toBe("mock");

    const payResponse = await client.pay(order.paymentId);
    expect(payResponse.status).toBe(200);
    const paid = successData(payResponse.body);
    expect(paid).toMatchObject({
      paymentId: order.paymentId,
      paymentStatus: "succeeded",
      subscription: { status: "active" },
      alreadyPaid: false,
    });
    expect(paid.subscription.currentPeriodEnd).not.toBeNull();

    const subscription = await prisma.subscription.findFirstOrThrow();
    expect(subscription.status).toBe("active");
    expect(subscription.planCode).toBe("premium_30d");
    expect(subscription.currentPeriodStart).not.toBeNull();
    expect(subscription.currentPeriodEnd).not.toBeNull();
    expect(
      subscription.currentPeriodEnd!.getTime() -
        subscription.currentPeriodStart!.getTime(),
    ).toBe(30 * DAY_MS);
    expect(subscription.currentPeriodEnd!.getTime()).toBeGreaterThan(Date.now());

    const payment = await prisma.payment.findFirstOrThrow();
    expect(payment.status).toBe("succeeded");
    expect(payment.paidAt).not.toBeNull();
    expect(await prisma.payment.count()).toBe(1);

    const after = successData((await client.getResult()).body);
    expect(after.tier).toBe("premium");
    if (after.tier !== "premium") throw new Error("Expected premium");
    expect(after.details.dailyCalorieTargetKcal).toBe(1700);
    expect(after.details.targetDate).not.toBeNull();
    expect(after.details.projection).toHaveLength(13);
  });

  it("reuses the pending checkout and never creates duplicate pending payments", async () => {
    const client = await preparedClient();
    const first = await client.checkout();
    const second = await client.checkout();

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(successData(second.body).paymentId).toBe(successData(first.body).paymentId);
    expect(await prisma.payment.count()).toBe(1);
    expect(await prisma.subscription.count()).toBe(1);

    const resultAfterCheckout = successData((await client.getResult()).body);
    expect(resultAfterCheckout.tier).toBe("preview");
  });

  it("treats repeated /pay as idempotent and never extends the period twice", async () => {
    const client = await preparedClient();
    const order = successData((await client.checkout()).body);
    const first = successData((await client.pay(order.paymentId)).body);

    const secondResponse = await client.pay(order.paymentId);
    expect(secondResponse.status).toBe(200);
    const second = successData(secondResponse.body);
    expect(second.alreadyPaid).toBe(true);
    expect(second.subscription.currentPeriodEnd).toBe(
      first.subscription.currentPeriodEnd,
    );
    expect(second.paymentStatus).toBe("succeeded");
    expect(await prisma.payment.count()).toBe(1);
    expect(await prisma.subscription.count()).toBe(1);

    const subscription = await prisma.subscription.findFirstOrThrow();
    expect(subscription.currentPeriodEnd!.toISOString()).toBe(
      first.subscription.currentPeriodEnd,
    );
    expect(successData((await client.getResult()).body).tier).toBe("premium");
  });

  it("rejects a second checkout while the subscription is active", async () => {
    const client = await preparedClient();
    const order = successData((await client.checkout()).body);
    await client.pay(order.paymentId);

    const second = await client.checkout();
    expect(second.status).toBe(409);
    expect(errorBody(second.body).code).toBe("ALREADY_SUBSCRIBED");
    expect(await prisma.payment.count()).toBe(1);
  });

  it("requires a completed assessment before checkout", async () => {
    const client = new ApiClient();
    await startSession(client);
    const response = await client.checkout();
    expect(response.status).toBe(409);
    expect(errorBody(response.body).code).toBe("ASSESSMENT_NOT_COMPLETED");
  });

  it("rejects unauthenticated checkout, pay and tampered request bodies", async () => {
    const anonymous = new ApiClient();
    expect((await anonymous.checkout()).status).toBe(401);
    expect(
      (
        await anonymous.pay("00000000-0000-4000-8000-000000000000")
      ).status,
    ).toBe(401);

    const client = await preparedClient();
    const tamperedCheckout = await client.checkout("premium_30d", {
      rawBody: JSON.stringify({ planCode: "premium_30d", amountCents: 1 }),
      headers: JSON_HEADERS,
    });
    expect(tamperedCheckout.status).toBe(422);
    expect(await prisma.payment.count()).toBe(0);

    const badPlan = await client.checkout("premium_365d");
    expect(badPlan.status).toBe(422);

    const order = successData((await client.checkout()).body);
    const tamperedPay = await client.pay(order.paymentId, {
      rawBody: JSON.stringify({
        paymentId: order.paymentId,
        amountCents: 1,
        status: "succeeded",
      }),
      headers: JSON_HEADERS,
    });
    expect(tamperedPay.status).toBe(422);
    expect(await prisma.payment.findFirstOrThrow()).toMatchObject({
      status: "pending",
    });
    expect(await prisma.subscription.findFirstOrThrow()).toMatchObject({
      status: "pending",
    });
  });

  it("does not reveal or let another session pay someone else's order", async () => {
    const owner = await preparedClient();
    const order = successData((await owner.checkout()).body);

    const attacker = new ApiClient();
    await startSession(attacker);
    const response = await attacker.pay(order.paymentId);
    expect(response.status).toBe(404);
    expect(errorBody(response.body).code).toBe("PAYMENT_NOT_FOUND");
    expect(await prisma.payment.findFirstOrThrow()).toMatchObject({
      status: "pending",
    });
    expect(await prisma.subscription.findFirstOrThrow()).toMatchObject({
      status: "pending",
    });

    const missing = await owner.pay("00000000-0000-4000-8000-000000000000");
    expect(missing.status).toBe(404);
    expect((await owner.pay(order.paymentId)).status).toBe(200);
  });

  it("handles a failed payment without activating the subscription", async () => {
    const client = await preparedClient();
    const order = successData((await client.checkout()).body);
    await prisma.payment.update({
      where: { id: order.paymentId },
      data: { status: "failed" },
    });

    const response = await client.pay(order.paymentId);
    expect(response.status).toBe(409);
    expect(errorBody(response.body).code).toBe("PAYMENT_NOT_PAYABLE");
    expect(await prisma.subscription.findFirstOrThrow()).toMatchObject({
      status: "pending",
    });
    expect(successData((await client.getResult()).body).tier).toBe("preview");
  });

  it("falls back to preview after expiry and lets the user buy a fresh period", async () => {
    const client = await preparedClient();
    const order = successData((await client.checkout()).body);
    await client.pay(order.paymentId);

    const subscription = await prisma.subscription.findFirstOrThrow();
    const expiredEnd = new Date(Date.now() - 60_000);
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: "active",
        currentPeriodStart: new Date(Date.now() - 31 * DAY_MS),
        currentPeriodEnd: expiredEnd,
      },
    });

    expect(successData((await client.getResult()).body).tier).toBe("preview");

    const stalePayResponse = await client.pay(order.paymentId);
    expect(stalePayResponse.status).toBe(200);
    const stalePay = successData(stalePayResponse.body);
    expect(stalePay.alreadyPaid).toBe(true);
    expect(stalePay.subscription.status).toBe("expired");
    expect(stalePay.subscription.currentPeriodEnd).toBe(expiredEnd.toISOString());
    expect(await prisma.payment.count()).toBe(1);
    expect(successData((await client.getResult()).body).tier).toBe("preview");

    const renewalCheckout = await client.checkout();
    expect(renewalCheckout.status).toBe(201);
    const renewalOrder = successData(renewalCheckout.body);
    expect(renewalOrder.paymentId).not.toBe(order.paymentId);
    expect(await prisma.payment.count()).toBe(2);
    expect(await prisma.subscription.findFirstOrThrow()).toMatchObject({
      status: "pending",
      currentPeriodStart: null,
      currentPeriodEnd: null,
    });

    const renewed = successData((await client.pay(renewalOrder.paymentId)).body);
    expect(renewed.subscription.status).toBe("active");
    expect(new Date(renewed.subscription.currentPeriodEnd!).getTime()).toBeGreaterThan(
      Date.now(),
    );
    expect(successData((await client.getResult()).body).tier).toBe("premium");
  });
});
