# API Reference

Base path: `/api/v1`

> Temporary public demo (local Serveo tunnel, not durable):
> `https://a7eef01bf3e155a0-49-140-189-70.serveousercontent.com`.
> Browsers must click **Continue to Site** on Serveo's first-visit warning;
> API clients and Node scripts can call it directly. See README for deployment
> notes.

All request and response bodies are JSON. Authenticated calls use the
`ch_session` HttpOnly cookie issued by `POST /sessions`; no user id is accepted
in a URL, query string, or request body.

## Conventions

- Success: `{ "data": ... }`
- Error:

```json
{
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "测评已在其他地方更新",
    "details": { "currentVersion": 5 },
    "requestId": "uuid"
  }
}
```

- Personalised responses send `Cache-Control: private, no-store`.
- Mutating requests accept `application/json` only (except `POST /sessions`,
  which has no body), reject request bodies over 16 KiB, and reject unknown
  fields.
- If an `Origin` header is present on a mutating request it must match
  `APP_ORIGIN` (or the request's own origin). Requests from non-browser clients
  without an `Origin` header are allowed.
- Protected routes authenticate before reading the body.
- IDs are UUID strings. Dates are UTC ISO-8601 timestamps; date-only fields are
  `YYYY-MM-DD`.
- A session cookie is a random 256-bit token. Only its SHA-256 hash is stored in
  PostgreSQL. Session lifetime is 90 days.

## Data validation

| Field | Rule |
|---|---|
| `gender` | `female` or `male` |
| `goal` | `lose_weight`, `gain_weight`, `maintain_weight` |
| `ageYears` | integer, 18–100 |
| `heightCm` | number, 100–250, at most one decimal |
| `weightKg` | number, 25–350, at most one decimal |
| `targetWeightKg` | number, 25–350, at most one decimal |
| `exerciseDaysPerWeek` | integer, 0–7 |

Target rules:

- `lose_weight`: target below current weight, target BMI >= 18.5
- `gain_weight`: target above current weight, target BMI <= 40
- `maintain_weight`: target equals current weight

Strings are not coerced to numbers. `NaN` and `Infinity` are rejected.
Decimals with more than one digit are rejected. Unknown fields, including
`__proto__`, are rejected by strict validation. The same ranges are also
enforced as PostgreSQL `CHECK` constraints.

## Endpoints

### `POST /sessions`

Creates or reuses an anonymous session.

- No body.
- No cookie, expired cookie, or invalid cookie → `201` with a new session.
- Valid cookie → `200`, reuses the session and its current assessment.
- Sets `ch_session` on new sessions. The raw token is never returned in JSON.

```json
{
  "data": {
    "session": { "id": "uuid", "expiresAt": "2027-03-25T10:00:00.000Z" },
    "assessment": {
      "id": "uuid",
      "status": "draft",
      "version": 0,
      "schemaVersion": 1,
      "answers": {
        "gender": null,
        "goal": null,
        "ageYears": null,
        "heightCm": null,
        "weightKg": null,
        "targetWeightKg": null,
        "exerciseDaysPerWeek": null
      },
      "progress": {
        "completedSteps": [],
        "nextStep": "gender",
        "canSubmit": false
      },
      "completedAt": null,
      "resultAvailable": false
    }
  }
}
```

### `GET /assessments/current`

Returns the current state for progress recovery.

- Active draft → that draft.
- Otherwise → the latest completed assessment.
- `401 UNAUTHENTICATED` without a valid session.
- `404 ASSESSMENT_NOT_FOUND` only for an inconsistent session without an
  assessment; normal session creation always creates one.

### `PUT /assessments/current/steps/{step}`

`step` is one of:

`gender` → `goal` → `age` → `height` → `weight` → `target-weight` → `activity`

The payload for each step is:

| Step | Body `data` |
|---|---|
| `gender` | `{ "gender": "female" \| "male" }` |
| `goal` | `{ "goal": "lose_weight" \| "gain_weight" \| "maintain_weight" }` |
| `age` | `{ "ageYears": 30 }` |
| `height` | `{ "heightCm": 165 }` |
| `weight` | `{ "weightKg": 65 }` |
| `target-weight` | `{ "targetWeightKg": 58 }` |
| `activity` | `{ "exerciseDaysPerWeek": 3 }` |

Request envelope:

```json
{ "data": { "heightCm": 165 }, "expectedVersion": 0 }
```

Response:

```json
{
  "data": {
    "assessment": { "...": "AssessmentState" },
    "changed": true
  }
}
```

Rules:

- All earlier steps must already be answered. Otherwise:
  `409 STEP_OUT_OF_ORDER`, with `details.nextStep` and `details.currentVersion`.
- A completed assessment is immutable: `409 ASSESSMENT_ALREADY_COMPLETED`.
- Repeating the exact stored data is an idempotent `200` no-op
  (`changed: false`) even when `expectedVersion` is stale.
- Different data with a stale version: `409 VERSION_CONFLICT` with
  `details.currentVersion`. Re-fetch and retry with the new version.
- A successful change increments `version` exactly once.
- Saving `target-weight` validates the target settings immediately and returns
  `422 VALIDATION_ERROR` when invalid.
- Changing `goal`, `height`, or `weight` can make an already-entered target
  invalid. In that case the target is cleared in the same update and
  `progress.nextStep` points back to `target-weight`.
- Earlier steps can be edited while the assessment is still a draft.
- `404 STEP_NOT_FOUND` for an unknown step slug.

### `POST /assessments/current/submit`

Body:

```json
{ "expectedVersion": 7 }
```

Computes and stores a result snapshot, marks the assessment complete, and
increments `version` once.

- Missing answers: `409 ASSESSMENT_INCOMPLETE` with `missingSteps`.
- Stale version while still a draft: `409 VERSION_CONFLICT`.
- Already completed: idempotent `200`; no new result is created.
- Concurrent submissions: only one result row can exist for the assessment.

### `GET /assessments/current/result`

- `401` without a session.
- `409 ASSESSMENT_NOT_COMPLETED` while the current assessment is a draft.
- Non-member or expired/pending/canceled subscription → `200`, preview only.
- Effective active subscription → `200`, premium view.

Preview example:

```json
{
  "data": {
    "tier": "preview",
    "computedAt": "2026-12-25T10:00:00.000Z",
    "summary": {
      "bmi": 23.88,
      "bmiCategory": "normal",
      "dailyCalorieRangeKcal": { "min": 1600, "max": 1800 }
    },
    "paywall": {
      "planCode": "premium_30d",
      "price": { "amountCents": 3900, "currency": "CNY" },
      "benefits": ["精准每日摄入", "预计达成日期", "12 周趋势曲线", "计划安全提示"]
    }
  }
}
```

Premium response adds `details` and omits `paywall`:

```json
{
  "data": {
    "tier": "premium",
    "computedAt": "2026-12-25T10:00:00.000Z",
    "summary": {
      "bmi": 23.88,
      "bmiCategory": "normal",
      "dailyCalorieRangeKcal": { "min": 1600, "max": 1800 }
    },
    "details": {
      "dailyCalorieTargetKcal": 1700,
      "bmrKcal": 1370,
      "tdeeKcal": 2120,
      "targetWeightKg": 58,
      "targetDate": "2027-05-07",
      "estimatedWeeks": 19,
      "weeklyRateKg": 0.38,
      "planFlags": [],
      "projection": [
        { "week": 0, "date": "2026-12-25", "weightKg": 65, "bmi": 23.88 }
      ],
      "algorithmVersion": "2026.1"
    }
  }
}
```

When a safety boundary prevents a calorie plan (`dailyCalorieTarget = null`),
the preview summary has `dailyCalorieRangeKcal: null`, the UI hides the buy
call-to-action, and checkout returns `409 PLAN_NOT_AVAILABLE`. The API keeps
the `paywall` metadata to avoid changing the preview response shape.

### `POST /subscriptions/checkout`

Body:

```json
{ "planCode": "premium_30d" }
```

The server owns money and subscription state. The client cannot send an amount,
currency, status, or user id.

- Not logged in: `401`.
- Current assessment not completed: `409 ASSESSMENT_NOT_COMPLETED`.
- No safe plan: `409 PLAN_NOT_AVAILABLE`.
- Already active: `409 ALREADY_SUBSCRIBED`.
- An open pending checkout is reused: `200` with the same `paymentId`.
- New pending checkout: `201`.

```json
{
  "data": {
    "paymentId": "uuid",
    "planCode": "premium_30d",
    "amount": { "amountCents": 3900, "currency": "CNY" },
    "status": "pending"
  }
}
```

### `POST /pay`

Mock payment confirmation.

```json
{ "paymentId": "uuid" }
```

- Requires the current session.
- The payment must belong to the current user. Unknown or foreign payments both
  return `404 PAYMENT_NOT_FOUND`, so ownership cannot be probed.
- A pending payment activates the subscription atomically: payment
  `pending → succeeded`, subscription `pending → active`, period start = now,
  period end = now + 30 days.
- Repeating a successful payment returns `200`, sets `alreadyPaid: true`, and
  does not extend the period.
- A failed payment returns `409 PAYMENT_NOT_PAYABLE`.
- Concurrent calls activate the subscription exactly once.

```json
{
  "data": {
    "paymentId": "uuid",
    "paymentStatus": "succeeded",
    "subscription": {
      "status": "active",
      "currentPeriodEnd": "2027-01-24T10:00:00.000Z"
    },
    "alreadyPaid": false
  }
}
```

This endpoint is a mock confirmation, not a real payment-provider webhook. A
production PSP integration should add a signature-verified webhook that calls
the same settlement transaction. Do not accept an amount or payment status from
the client.

## Access tiers

| Subscription state | Effective entitlement | Result API |
|---|---|---|
| `active`, period end in future | yes | `tier: premium`, full `details` |
| `active`, period end in past | no | `tier: preview`, no `details` |
| `pending`, `expired`, `canceled` | no | `tier: preview`, no `details` |
| no subscription | no | `tier: preview`, no `details` |

The preview serializer is an allowlist. The strings `details`, `targetDate`,
`projection`, `dailyCalorieTargetKcal`, `bmrKcal`, `tdeeKcal`, and
`weeklyRateKg` are absent from the preview response, including nested keys.

## Error codes

| HTTP | Code | Meaning |
|---|---|---|
| 400 | `INVALID_JSON` | Malformed JSON body |
| 401 | `UNAUTHENTICATED` | Missing or invalid session |
| 403 | `ORIGIN_NOT_ALLOWED` | Mutating browser request with an untrusted Origin |
| 404 | `STEP_NOT_FOUND` | Unknown step slug |
| 404 | `ASSESSMENT_NOT_FOUND` | No current assessment for this session |
| 404 | `PAYMENT_NOT_FOUND` | Payment missing or not owned by this user |
| 409 | `STEP_OUT_OF_ORDER` | Prerequisite step missing |
| 409 | `VERSION_CONFLICT` | Optimistic-lock mismatch |
| 409 | `ASSESSMENT_ALREADY_COMPLETED` | Draft-only operation after submit |
| 409 | `ASSESSMENT_INCOMPLETE` | Submit before all answers exist |
| 409 | `ASSESSMENT_NOT_COMPLETED` | Checkout or result before submit |
| 409 | `PLAN_NOT_AVAILABLE` | Safety flags prevent a calorie plan |
| 409 | `ALREADY_SUBSCRIBED` | Checkout while entitlement is active |
| 409 | `PAYMENT_NOT_PAYABLE` | Payment cannot be completed in its state |
| 413 | `PAYLOAD_TOO_LARGE` | Request body above 16 KiB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Request body is not `application/json` |
| 422 | `VALIDATION_ERROR` | Field, type, enum, range, precision, or target rule failure |
| 500 | `INTERNAL_ERROR` | Unexpected server failure; details are not exposed |

## Replay examples

### Compare seeded paid and unpaid sessions

These two cookies are intentionally public synthetic demo sessions:

```text
unpaid: unpaid_KVJ_LZ2fKHGZgIEOUtdKy-NHqypZ-OJAN2qjj7ZBKbE
paid:   paid_qwU119z3FvWAdMBHjsWg7bvgA6vKWAW_1V-V2hoUA2U
```

```bash
BASE=http://localhost:3000

curl -s -H "Cookie: ch_session=unpaid_KVJ_LZ2fKHGZgIEOUtdKy-NHqypZ-OJAN2qjj7ZBKbE" \
  "$BASE/api/v1/assessments/current/result"

curl -s -H "Cookie: ch_session=paid_qwU119z3FvWAdMBHjsWg7bvgA6vKWAW_1V-V2hoUA2U" \
  "$BASE/api/v1/assessments/current/result"
```

Expected: the first returns `tier: preview`; the second returns `tier: premium`
with `details.targetDate`.

### Fresh session → pay → full result

The cross-platform replay script creates a brand-new session, writes all seven
steps, submits, checks that the preview contains no protected fields, then
completes checkout and `/pay`:

```bash
node scripts/demo-api-flow.mjs http://localhost:3000
```

The Postman collection in [`docs/postman_collection.json`](./postman_collection.json)
contains the same requests and captures `paymentId` from checkout. Clear
Postman's cookie jar before replaying. The checked-in collection runs the two
explicit-cookie demo requests first, then the fresh-session funnel, so a
single Newman run does not let the fresh-session cookie override the fixture
cookies.

For a raw cURL demonstration of `/pay`, use a fresh session and a pending
checkout. The important calls look like:

```bash
BASE=http://localhost:3000
JAR=/tmp/chuheng-cookies.txt

curl -s -c "$JAR" -X POST "$BASE/api/v1/sessions"

# ... save all seven steps (PUT) and submit (POST) with expectedVersion 0..7 ...

curl -s -b "$JAR" -X POST "$BASE/api/v1/subscriptions/checkout" \
  -H "Content-Type: application/json" \
  -d '{"planCode":"premium_30d"}'

# Copy data.paymentId from the response, then:
PAYMENT_ID=<paymentId>
curl -s -b "$JAR" -X POST "$BASE/api/v1/pay" \
  -H "Content-Type: application/json" \
  -d "{\"paymentId\":\"$PAYMENT_ID\"}"

curl -s -b "$JAR" "$BASE/api/v1/assessments/current/result"
```

The precise step-by-step cURL version, including every payload and expected
version, is in the Postman collection and in
[`scripts/demo-api-flow.mjs`](../scripts/demo-api-flow.mjs).

## Limits and production notes

- No rate limiting is implemented. Add IP/user limits at the edge or with Redis
  before opening a real public funnel.
- No login or account recovery: a lost cookie means lost access to that
  anonymous account.
- The mock payment intentionally has no charge, refund, or recurring billing.
- Supabase RLS is enabled with no anon/authenticated policies; access is
  server-side Prisma only.
