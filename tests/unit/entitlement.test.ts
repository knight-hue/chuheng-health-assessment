import { describe, expect, it } from "vitest";

import {
  effectiveSubscriptionStatus,
  isEntitled,
} from "@/domain/entitlement";

describe("effective subscription status", () => {
  const now = new Date("2026-12-25T10:00:00.000Z");

  it("is active only while an active subscription is inside its period", () => {
    expect(
      isEntitled(
        { status: "active", currentPeriodEnd: new Date("2026-12-25T10:00:00.001Z") },
        now,
      ),
    ).toBe(true);
    expect(
      isEntitled(
        { status: "active", currentPeriodEnd: new Date("2026-12-25T10:00:00.000Z") },
        now,
      ),
    ).toBe(false);
    expect(
      isEntitled(
        { status: "active", currentPeriodEnd: new Date("2026-12-24T10:00:00.000Z") },
        now,
      ),
    ).toBe(false);
    expect(isEntitled({ status: "active", currentPeriodEnd: null }, now)).toBe(false);
  });

  it("treats pending, expired, canceled and missing subscriptions as not entitled", () => {
    for (const status of ["pending", "expired", "canceled"] as const) {
      expect(isEntitled({ status, currentPeriodEnd: null }, now)).toBe(false);
      expect(effectiveSubscriptionStatus({ status, currentPeriodEnd: null }, now)).toBe(status);
    }
    expect(effectiveSubscriptionStatus(null, now)).toBeNull();
    expect(effectiveSubscriptionStatus({ status: "active", currentPeriodEnd: null }, now)).toBe(
      "expired",
    );
  });
});
