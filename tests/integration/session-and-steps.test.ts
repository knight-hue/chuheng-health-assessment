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
import { VALID_STEPS } from "../helpers/fixtures";

beforeEach(async () => {
  await resetDatabase();
});

describe("anonymous sessions", () => {
  it("creates a user, hashed session token, and an empty draft in one flow", async () => {
    const client = new ApiClient();
    const response = await client.startSession();

    expect(response.status).toBe(201);
    expect(response.setCookie).toContain("ch_session=");
    expect(response.setCookie).toContain("HttpOnly");
    expect(response.setCookie).toContain("SameSite=lax");
    expect(response.setCookie).toContain("Path=/");

    const data = successData(response.body);
    expect(data.session.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(data.assessment).toMatchObject({
      status: "draft",
      version: 0,
      answers: {
        gender: null,
        goal: null,
        ageYears: null,
        heightCm: null,
        weightKg: null,
        targetWeightKg: null,
        exerciseDaysPerWeek: null,
      },
      progress: {
        completedSteps: [],
        nextStep: "gender",
        canSubmit: false,
      },
      resultAvailable: false,
    });

    const sessions = await prisma.authSession.findMany();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.tokenHash).not.toBe(client.cookie);
    expect(sessions[0]?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(client.cookie).toHaveLength(43);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.assessment.count()).toBe(1);
  });

  it("reuses an existing valid session rather than creating another user", async () => {
    const client = new ApiClient();
    const first = await client.startSession();
    const firstData = successData(first.body);

    const second = await client.startSession();
    const secondData = successData(second.body);

    expect(second.status).toBe(200);
    expect(second.setCookie).toBeNull();
    expect(secondData.session.id).toBe(firstData.session.id);
    expect(secondData.assessment.id).toBe(firstData.assessment.id);
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.assessment.count()).toBe(1);
  });

  it("rejects missing, tampered, and expired session credentials", async () => {
    const anonymous = new ApiClient();
    const missing = await anonymous.getCurrent();
    expect(missing.status).toBe(401);
    expect(errorBody(missing.body).code).toBe("UNAUTHENTICATED");

    const tampered = new ApiClient("a".repeat(43));
    const bad = await tampered.getCurrent();
    expect(bad.status).toBe(401);

    const client = new ApiClient();
    await startSession(client);
    const oldAssessmentId = successData((await client.getCurrent()).body).assessment.id;
    await prisma.authSession.updateMany({
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expired = await client.getCurrent();
    expect(expired.status).toBe(401);

    const fresh = await client.startSession();
    expect(fresh.status).toBe(201);
    const freshData = successData(fresh.body);
    expect(freshData.assessment.id).not.toBe(oldAssessmentId);
    expect(await prisma.assessment.count()).toBe(2);
    expect(await prisma.authSession.count()).toBe(2);
  });

  it("keeps two anonymous sessions isolated", async () => {
    const alice = new ApiClient();
    const bob = new ApiClient();
    await startSession(alice);
    await startSession(bob);

    const saved = await alice.putStep("gender", { gender: "female" }, 0);
    expect(saved.status).toBe(200);

    const bobState = successData((await bob.getCurrent()).body).assessment;
    expect(bobState.answers.gender).toBeNull();
    expect(bobState.version).toBe(0);
    const aliceState = successData((await alice.getCurrent()).body).assessment;
    expect(aliceState.answers.gender).toBe("female");
  });
});

describe("step persistence and recovery", () => {
  it("saves incrementally and resumes at the next unanswered step", async () => {
    const client = new ApiClient();
    await startSession(client);

    for (const [index, item] of VALID_STEPS.slice(0, 4).entries()) {
      const saved = await client.putStep(
        item.step,
        item.data as Record<string, unknown>,
        index,
      );
      expect(saved.status).toBe(200);
      const data = successData(saved.body);
      expect(data.changed).toBe(true);
      expect(data.assessment.version).toBe(index + 1);
    }

    const resumed = await client.getCurrent();
    expect(resumed.status).toBe(200);
    const state = successData(resumed.body).assessment;
    expect(state.version).toBe(4);
    expect(state.answers).toMatchObject({
      gender: "female",
      goal: "lose_weight",
      ageYears: 30,
      heightCm: 165,
      weightKg: null,
      targetWeightKg: null,
      exerciseDaysPerWeek: null,
    });
    expect(state.progress).toEqual({
      completedSteps: ["gender", "goal", "age", "height"],
      nextStep: "weight",
      canSubmit: false,
    });
  });

  it("finishes all seven steps and reports that it can be submitted", async () => {
    const client = new ApiClient();
    await startSession(client);
    const result = await fillValidSteps(client);

    expect(result.version).toBe(7);
    expect(result.assessment.progress).toEqual({
      completedSteps: [
        "gender",
        "goal",
        "age",
        "height",
        "weight",
        "target-weight",
        "activity",
      ],
      nextStep: null,
      canSubmit: true,
    });
    expect(result.assessment.answers).toEqual({
      gender: "female",
      goal: "lose_weight",
      ageYears: 30,
      heightCm: 165,
      weightKg: 65,
      targetWeightKg: 58,
      exerciseDaysPerWeek: 3,
    });
  });

  it("rejects out-of-order steps without writing any data", async () => {
    const client = new ApiClient();
    await startSession(client);

    const response = await client.putStep(
      "height",
      { heightCm: 165 },
      0,
    );
    expect(response.status).toBe(409);
    const error = errorBody(response.body);
    expect(error.code).toBe("STEP_OUT_OF_ORDER");
    expect(error.details).toMatchObject({ nextStep: "gender", currentVersion: 0 });

    const state = successData((await client.getCurrent()).body).assessment;
    expect(state.version).toBe(0);
    expect(state.answers.heightCm).toBeNull();
  });

  it("treats an identical stale retry as an idempotent no-op", async () => {
    const client = new ApiClient();
    await startSession(client);

    const first = await client.putStep("gender", { gender: "female" }, 0);
    expect(first.status).toBe(200);
    expect(successData(first.body).changed).toBe(true);

    const duplicate = await client.putStep("gender", { gender: "female" }, 0);
    expect(duplicate.status).toBe(200);
    expect(successData(duplicate.body).changed).toBe(false);
    expect(successData(duplicate.body).assessment.version).toBe(1);
    expect(await prisma.assessment.findFirst()).toMatchObject({ revision: 1 });
  });

  it("rejects a stale write when the content differs, then accepts the current version", async () => {
    const client = new ApiClient();
    await startSession(client);
    await client.putStep("gender", { gender: "female" }, 0);

    const conflict = await client.putStep("gender", { gender: "male" }, 0);
    expect(conflict.status).toBe(409);
    expect(errorBody(conflict.body)).toMatchObject({
      code: "VERSION_CONFLICT",
      details: { currentVersion: 1 },
    });
    expect((await prisma.assessment.findFirst())?.gender).toBe("female");

    const updated = await client.putStep("gender", { gender: "male" }, 1);
    expect(updated.status).toBe(200);
    expect(successData(updated.body).assessment.answers.gender).toBe("male");
    expect(successData(updated.body).assessment.version).toBe(2);
  });

  it("clears a dependent target when goal changes and makes it invalid", async () => {
    const client = new ApiClient();
    await startSession(client);
    const { version } = await fillValidSteps(client);

    const changed = await client.putStep(
      "goal",
      { goal: "gain_weight" },
      version,
    );
    expect(changed.status).toBe(200);
    const data = successData(changed.body);
    expect(data.assessment.version).toBe(version + 1);
    expect(data.assessment.answers.goal).toBe("gain_weight");
    expect(data.assessment.answers.targetWeightKg).toBeNull();
    expect(data.assessment.progress.nextStep).toBe("target-weight");
    expect(data.assessment.progress.canSubmit).toBe(false);
    expect(data.assessment.answers.exerciseDaysPerWeek).toBe(3);

    const staleActivity = await client.putStep(
      "activity",
      { exerciseDaysPerWeek: 4 },
      data.assessment.version,
    );
    expect(staleActivity.status).toBe(409);
    expect(errorBody(staleActivity.body).code).toBe("STEP_OUT_OF_ORDER");

    const newTarget = await client.putStep(
      "target-weight",
      { targetWeightKg: 70 },
      data.assessment.version,
    );
    expect(newTarget.status).toBe(200);
    expect(successData(newTarget.body).assessment.progress).toMatchObject({
      nextStep: null,
      canSubmit: true,
    });
    const stored = await prisma.assessment.findFirst();
    expect(stored?.goal).toBe("gain_weight");
    expect(Number(stored?.targetWeightKg)).toBe(70);
  });

  it("rejects an unreasonable target immediately and leaves the draft unchanged", async () => {
    const client = new ApiClient();
    await startSession(client);
    for (const [index, item] of VALID_STEPS.slice(0, 5).entries()) {
      const response = await client.putStep(
        item.step,
        item.data as Record<string, unknown>,
        index,
      );
      expect(response.status).toBe(200);
    }

    const invalid = await client.putStep(
      "target-weight",
      { targetWeightKg: 70 },
      5,
    );
    expect(invalid.status).toBe(422);
    const error = errorBody(invalid.body);
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "data.targetWeightKg",
          code: "TARGET_DIRECTION",
        }),
      ]),
    );
    const state = successData((await client.getCurrent()).body).assessment;
    expect(state.version).toBe(5);
    expect(state.answers.targetWeightKg).toBeNull();

    const valid = await client.putStep(
      "target-weight",
      { targetWeightKg: 58 },
      5,
    );
    expect(valid.status).toBe(200);
  });

  it("does not allow steps to be edited after submission", async () => {
    const client = new ApiClient();
    await startSession(client);
    const completed = await completeValidAssessment(client);
    expect(completed.status).toBe("completed");

    const response = await client.putStep(
      "gender",
      { gender: "male" },
      completed.version,
    );
    expect(response.status).toBe(409);
    expect(errorBody(response.body).code).toBe("ASSESSMENT_ALREADY_COMPLETED");
  });

  it("requires authentication for step reads and writes", async () => {
    const anonymous = new ApiClient();
    expect((await anonymous.getCurrent()).status).toBe(401);
    expect(
      (await anonymous.putStep("gender", { gender: "female" }, 0)).status,
    ).toBe(401);
  });
});
