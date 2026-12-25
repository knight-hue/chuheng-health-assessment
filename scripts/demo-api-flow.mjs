#!/usr/bin/env node
/**
 * Fresh-session API replay: create → 7 steps → submit → preview → checkout →
 * /pay → premium. Works against a local server or a deployed HTTPS demo.
 *
 * Usage: node scripts/demo-api-flow.mjs https://your-demo.example
 */
import process from "node:process";

const baseUrl = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
let cookie = "";

const STEPS = [
  ["gender", { gender: "female" }],
  ["goal", { goal: "lose_weight" }],
  ["age", { ageYears: 30 }],
  ["height", { heightCm: 165 }],
  ["weight", { weightKg: 65 }],
  ["target-weight", { targetWeightKg: 58 }],
  ["activity", { exerciseDaysPerWeek: 3 }],
];

async function api(path, method, body) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const setCookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie")].filter(Boolean);
  for (const value of setCookies) {
    const match = /(?:^|,\s*)ch_session=([^;]+)/.exec(value);
    if (match?.[1]) cookie = `ch_session=${match[1]}`;
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // The error below will include the HTTP status.
  }
  if (!response.ok) {
    const code = payload?.error?.code ?? "HTTP_ERROR";
    const message = payload?.error?.message ?? "request failed";
    throw new Error(`${method} ${path} -> ${response.status} ${code}: ${message}`);
  }
  return payload.data;
}

async function main() {
  console.log(`Base URL: ${baseUrl}`);
  const created = await api("/api/v1/sessions", "POST");
  console.log(`1. Session created: ${created.session.id}`);

  let version = created.assessment.version;
  for (const [step, data] of STEPS) {
    const saved = await api(`/api/v1/assessments/current/steps/${step}`, "PUT", {
      data,
      expectedVersion: version,
    });
    version = saved.assessment.version;
  }
  console.log(`2. Seven steps saved, version=${version}`);

  await api("/api/v1/assessments/current/submit", "POST", {
    expectedVersion: version,
  });
  console.log("3. Submitted");

  const preview = await api("/api/v1/assessments/current/result", "GET");
  if (preview.tier !== "preview") throw new Error("Expected a preview before payment");
  if ("details" in preview || JSON.stringify(preview).includes('"targetDate"')) {
    throw new Error("Protected premium fields leaked in the preview response");
  }
  console.log("4. Preview:", JSON.stringify(preview.summary));

  const order = await api("/api/v1/subscriptions/checkout", "POST", {
    planCode: "premium_30d",
  });
  console.log(`5. Checkout created: payment=${order.paymentId} amount=${order.amount.amountCents} ${order.amount.currency}`);

  const paid = await api("/api/v1/pay", "POST", { paymentId: order.paymentId });
  console.log(`6. Paid: subscription=${paid.subscription.status} right away`);

  const full = await api("/api/v1/assessments/current/result", "GET");
  if (full.tier !== "premium" || !full.details) {
    throw new Error("Result did not unlock after payment");
  }
  console.log(
    `7. Premium unlocked: dailyCalories=${full.details.dailyCalorieTargetKcal} targetDate=${full.details.targetDate} weeks=${full.details.estimatedWeeks}`,
  );
  console.log("API flow completed successfully.");
}

main().catch((error) => {
  console.error(`Demo flow failed: ${error.message}`);
  process.exitCode = 1;
});
