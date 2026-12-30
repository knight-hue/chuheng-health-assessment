#!/usr/bin/env node
/** Generates the checked-in Postman collection from a small template. */
import { writeFile } from "node:fs/promises";
import path from "node:path";

const jsonHeader = { key: "Content-Type", value: "application/json" };
const acceptHeader = { key: "Accept", value: "application/json" };
const url = (pathname) => ({
  raw: `{{baseUrl}}${pathname}`,
  host: ["{{baseUrl}}"],
  path: pathname.split("/").filter(Boolean),
});

function requestItem(name, method, pathname, options = {}) {
  const headers = [acceptHeader, ...(options.headers ?? [])];
  if (options.body !== undefined) headers.push(jsonHeader);
  return {
    name,
    event: options.test
      ? [
          {
            listen: "test",
            script: {
              type: "text/javascript",
              exec: options.test,
            },
          },
        ]
      : [],
    request: {
      method,
      header: headers,
      url: url(pathname),
      ...(options.body === undefined
        ? {}
        : {
            body: {
              mode: "raw",
              raw: JSON.stringify(options.body, null, 2),
              options: { raw: { language: "json" } },
            },
          }),
    },
  };
}

const steps = [
  ["gender", { gender: "female" }, 0],
  ["goal", { goal: "lose_weight" }, 1],
  ["age", { ageYears: 30 }, 2],
  ["height", { heightCm: 165 }, 3],
  ["weight", { weightKg: 65 }, 4],
  ["target-weight", { targetWeightKg: 58 }, 5],
  ["activity", { exerciseDaysPerWeek: 3 }, 6],
];

const funnelItems = [
  requestItem("01 Create anonymous session", "POST", "/api/v1/sessions", {
    test: [
      "pm.test('session created or reused', () => pm.expect([200, 201]).to.include(pm.response.code));",
    ],
  }),
  ...steps.map(([step, data, expectedVersion], index) =>
    requestItem(
      `${String(index + 2).padStart(2, "0")} Save ${step}`,
      "PUT",
      `/api/v1/assessments/current/steps/${step}`,
      {
        body: { data, expectedVersion },
        test: ["pm.test('step saved', () => pm.expect(pm.response.code).to.equal(200));"],
      },
    ),
  ),
  requestItem("09 Submit assessment", "POST", "/api/v1/assessments/current/submit", {
    body: { expectedVersion: 7 },
    test: ["pm.test('submitted', () => pm.expect(pm.response.code).to.equal(200));"],
  }),
  requestItem("10 Preview result (no premium fields)", "GET", "/api/v1/assessments/current/result", {
    test: [
      "const body = pm.response.json();",
      "pm.test('preview tier', () => pm.expect(body.data.tier).to.equal('preview'));",
      "pm.test('protected fields are absent', () => {",
      "  pm.expect(body.data.details).to.be.undefined;",
      "  pm.expect(JSON.stringify(body)).to.not.include('\"targetDate\"');",
      "  pm.expect(JSON.stringify(body)).to.not.include('\"projection\"');",
      "});",
    ],
  }),
  requestItem("11 Create checkout", "POST", "/api/v1/subscriptions/checkout", {
    body: { planCode: "premium_30d" },
    test: [
      "const body = pm.response.json();",
      "pm.test('checkout created or reused', () => pm.expect([200, 201]).to.include(pm.response.code));",
      "pm.collectionVariables.set('paymentId', body.data.paymentId);",
    ],
  }),
  requestItem("12 Confirm mock payment", "POST", "/api/v1/pay", {
    body: { paymentId: "{{paymentId}}" },
    test: [
      "const body = pm.response.json();",
      "pm.test('payment succeeded', () => pm.expect(body.data.paymentStatus).to.equal('succeeded'));",
      "pm.test('subscription active', () => pm.expect(body.data.subscription.status).to.equal('active'));",
    ],
  }),
  requestItem("13 Fetch full result", "GET", "/api/v1/assessments/current/result", {
    test: [
      "const body = pm.response.json();",
      "pm.test('premium tier', () => pm.expect(body.data.tier).to.equal('premium'));",
      "pm.test('target date exists', () => pm.expect(body.data.details.targetDate).to.be.a('string'));",
    ],
  }),
  requestItem("14 Repeat /pay (idempotent)", "POST", "/api/v1/pay", {
    body: { paymentId: "{{paymentId}}" },
    test: [
      "const body = pm.response.json();",
      "pm.test('already paid, not extended twice', () => pm.expect(body.data.alreadyPaid).to.equal(true));",
    ],
  }),
];

const demoItems = [
  requestItem(
    "Unpaid completed session: preview",
    "GET",
    "/api/v1/assessments/current/result",
    {
      headers: [{ key: "Cookie", value: "ch_session={{unpaidSessionToken}}" }],
      test: [
        "const body = pm.response.json();",
        "pm.test('preview only', () => pm.expect(body.data.tier).to.equal('preview'));",
      ],
    },
  ),
  requestItem(
    "Paid completed session: full result",
    "GET",
    "/api/v1/assessments/current/result",
    {
      headers: [{ key: "Cookie", value: "ch_session={{paidSessionToken}}" }],
      test: [
        "const body = pm.response.json();",
        "pm.test('premium result', () => pm.expect(body.data.tier).to.equal('premium'));",
        "pm.test('protected details visible', () => pm.expect(body.data.details.targetDate).to.exist);",
      ],
    },
  ),
];

const collection = {
  info: {
    name: "初衡 CHUHENG · 健康测评 API",
    description:
      "Full funnel replay for the CHUHENG health assessment demo. Cookie jar must be enabled for the fresh-session folder. Clear Postman cookies before replaying from the start. The demo folders use the public seeded session tokens.",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  item: [
    { name: "Seeded demo sessions", item: demoItems },
    { name: "Fresh session funnel", item: funnelItems },
  ],
  variable: [
    { key: "baseUrl", value: "http://localhost:3000" },
    { key: "paymentId", value: "" },
    {
      key: "paidSessionToken",
      value: "paid_qwU119z3FvWAdMBHjsWg7bvgA6vKWAW_1V-V2hoUA2U",
    },
    {
      key: "unpaidSessionToken",
      value: "unpaid_KVJ_LZ2fKHGZgIEOUtdKy-NHqypZ-OJAN2qjj7ZBKbE",
    },
  ],
};

const output = path.resolve(process.cwd(), "docs/postman_collection.json");
await writeFile(output, `${JSON.stringify(collection, null, 2)}\n`, "utf8");
console.log(`Wrote ${output}`);
