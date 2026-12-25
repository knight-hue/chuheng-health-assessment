import { Prisma } from "@prisma/client";

import { AppError } from "@/domain/errors";
import type { CheckoutView, PayView } from "@/domain/contracts";
import {
  effectiveSubscriptionStatus,
  isEntitled,
} from "@/domain/entitlement";
import { PREMIUM_PLAN } from "@/domain/plans";
import type { SubscriptionStatus } from "@/domain/types";
import { prisma } from "@/server/db";
import { findCurrentAssessmentWithResult } from "@/server/services/assessment";

const DAY_MS = 24 * 60 * 60 * 1000;

type TransactionClient = Prisma.TransactionClient;

async function lockUser(tx: TransactionClient, userId: string): Promise<void> {
  await tx.$queryRaw`
    SELECT "id" FROM "users"
    WHERE "id" = CAST(${userId} AS uuid)
    FOR UPDATE
  `;
}

function entitlementConflict(): AppError {
  return new AppError(409, "ALREADY_SUBSCRIBED", "当前已经有有效的完整计划");
}

function paymentNotFound(): AppError {
  return new AppError(404, "PAYMENT_NOT_FOUND", "支付订单不存在");
}

export async function createCheckout(
  userId: string,
): Promise<{ view: CheckoutView; created: boolean }> {
  const assessment = await findCurrentAssessmentWithResult(userId);
  if (assessment?.status !== "completed" || !assessment.result) {
    throw new AppError(
      409,
      "ASSESSMENT_NOT_COMPLETED",
      "请先完成测评并生成结果",
    );
  }
  if (assessment.result.dailyCalorieTarget === null) {
    throw new AppError(
      409,
      "PLAN_NOT_AVAILABLE",
      "当前结果需要专业评估，暂不支持购买完整计划",
    );
  }

  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);

    let subscription = await tx.subscription.findUnique({
      where: { userId },
      include: {
        payments: {
          where: { status: "pending" },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (subscription && isEntitled(subscription, now)) {
      throw entitlementConflict();
    }

    let payment = subscription?.payments[0];
    if (payment) {
      return {
        view: {
          paymentId: payment.id,
          planCode: PREMIUM_PLAN.code,
          amount: { amountCents: payment.amountCents, currency: payment.currency },
          status: "pending",
        },
        created: false,
      };
    }

    if (subscription) {
      subscription = await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          planCode: PREMIUM_PLAN.code,
          status: "pending",
          currentPeriodStart: null,
          currentPeriodEnd: null,
        },
        include: {
          payments: {
            where: { status: "pending" },
            orderBy: { createdAt: "desc" },
          },
        },
      });
    } else {
      subscription = await tx.subscription.create({
        data: {
          userId,
          planCode: PREMIUM_PLAN.code,
          status: "pending",
        },
        include: {
          payments: {
            where: { status: "pending" },
            orderBy: { createdAt: "desc" },
          },
        },
      });
    }

    payment = await tx.payment.create({
      data: {
        subscriptionId: subscription.id,
        amountCents: PREMIUM_PLAN.priceCents,
        currency: PREMIUM_PLAN.currency,
        status: "pending",
        provider: "mock",
      },
    });

    return {
      view: {
        paymentId: payment.id,
        planCode: PREMIUM_PLAN.code,
        amount: { amountCents: payment.amountCents, currency: payment.currency },
        status: "pending",
      },
      created: true,
    };
  });
}

export async function pay(userId: string, paymentId: string): Promise<PayView> {
  const initial = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { subscription: { select: { userId: true } } },
  });
  if (!initial || initial.subscription.userId !== userId) {
    throw paymentNotFound();
  }

  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);

    const payment = await tx.payment.findFirst({
      where: {
        id: paymentId,
        subscription: { userId },
      },
      include: { subscription: true },
    });
    if (!payment) throw paymentNotFound();

    if (payment.status === "failed") {
      throw new AppError(409, "PAYMENT_NOT_PAYABLE", "该支付订单已失败");
    }

    if (payment.status === "succeeded") {
      const status = effectiveSubscriptionStatus(payment.subscription, now);
      return {
        paymentId: payment.id,
        paymentStatus: "succeeded" as const,
        subscription: {
          status: status === "active" ? ("active" as const) : ("expired" as const),
          currentPeriodEnd:
            payment.subscription.currentPeriodEnd?.toISOString() ?? null,
        },
        alreadyPaid: true,
      };
    }

    if (isEntitled(payment.subscription, now)) {
      throw entitlementConflict();
    }

    const updatedPayment = await tx.payment.updateMany({
      where: { id: paymentId, status: "pending" },
      data: { status: "succeeded", paidAt: now },
    });
    if (updatedPayment.count !== 1) {
      throw new AppError(409, "PAYMENT_NOT_PAYABLE", "该支付订单当前无法支付");
    }

    const subscription = await tx.subscription.update({
      where: { id: payment.subscriptionId },
      data: {
        planCode: PREMIUM_PLAN.code,
        status: "active",
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + PREMIUM_PLAN.durationDays * DAY_MS),
      },
    });

    return {
      paymentId: payment.id,
      paymentStatus: "succeeded" as const,
      subscription: {
        status: "active" as const,
        currentPeriodEnd: subscription.currentPeriodEnd!.toISOString(),
      },
      alreadyPaid: false,
    };
  });
}

export async function getEffectiveSubscription(
  userId: string,
  now: Date = new Date(),
): Promise<{ status: SubscriptionStatus | null }> {
  const subscription = await prisma.subscription.findUnique({
    where: { userId },
    select: { status: true, currentPeriodEnd: true },
  });
  return {
    status: subscription ? effectiveSubscriptionStatus(subscription, now) : null,
  };
}
