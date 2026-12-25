import type { SubscriptionStatus } from "./types";

export type SubscriptionSnapshot = {
  status: SubscriptionStatus;
  currentPeriodStart?: Date | null;
  currentPeriodEnd?: Date | null;
};

export function effectiveSubscriptionStatus(
  subscription: Pick<SubscriptionSnapshot, "status" | "currentPeriodEnd"> | null,
  now: Date = new Date(),
): SubscriptionStatus | null {
  if (!subscription) return null;
  if (subscription.status !== "active") return subscription.status;
  if (!subscription.currentPeriodEnd) return "expired";
  return subscription.currentPeriodEnd.getTime() > now.getTime()
    ? "active"
    : "expired";
}

export function isEntitled(
  subscription: Pick<SubscriptionSnapshot, "status" | "currentPeriodEnd"> | null,
  now: Date = new Date(),
): boolean {
  return effectiveSubscriptionStatus(subscription, now) === "active";
}
