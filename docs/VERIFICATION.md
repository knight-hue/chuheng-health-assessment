# Local verification record

Date: 2026-12-26 (Asia/Shanghai) — local checks on 2026-12-25, public deployment checks on 2026-12-26

Environment:

- Windows, Node.js v24.22.3, pnpm 11.28.5
- PostgreSQL 16 (Docker container; tests use a disposable database)
- Next.js 16.5.3, Prisma 6.19.3, Vitest 5.1.2, Playwright 1.66.1

## Commands actually run

### 1. Lint and typecheck

```text
eslint .                    exit 0
tsc --noEmit                exit 0
```

### 2. Unit + integration suite with coverage

Command:

```bash
node scripts/test.mjs --coverage
```

Result:

```text
Test Files  11 passed (11)
Tests       93 passed (93)
```

Coverage scope: `src/domain`, `src/server/services`, `src/server/auth.ts`.
The UI and thin route-handler files are exercised by E2E rather than included
in this number. Thresholds in `vitest.config.mts`: statements 90, branches 80,
functions 90, lines 90.

```text
All files         |
  Stmts 91.66% | Branch 84.81% | Funcs 94.59% | Lines 94.54%
```

The suite uses real PostgreSQL and committed migrations. It covers:

- algorithm boundaries, target BMI limits, safety floors, no-safe-plan branches;
- session creation/reuse/expiry/tampering;
- incremental steps, resume, out-of-order writes, stale versions, identical-data
  idempotency, optimistic locking and dependency cleanup;
- submit idempotency and concurrent submits;
- preview vs premium response shapes and field absence;
- checkout/pay state machine, idempotent pay, concurrent checkout/pay, ownership;
- HTTP content-type/JSON/size/origin/auth validation;
- direct database constraint tests, including out-of-range values, partial
  unique indexes, negative payments, invalid periods and duplicate token hashes.

### 3. Mutation spot checks

Each mutation was applied temporarily, the targeted tests were run, and the
original file was restored (hashes verified afterwards).

| Temporary mutation | Result | Restored |
|---|---|---|
| BMI `25` boundary changed to `26` | `algorithm.test.ts`: 1 failed / 12 passed | yes |
| Protected `details` added back to the preview object | `result-view.test.ts`: 2 failed / 1 passed | yes |
| `isEntitled` changed to check only `status` | `entitlement.test.ts`: 1 failed / 1 passed | yes |

This confirms the important tests fail when the guard they are supposed to
protect is broken.

### 4. Production build

`next build` completes successfully. Route table includes:

```text
/                       static
/quiz                   static shell
/result                 static shell
/api/v1/sessions        dynamic
/api/v1/assessments/current   dynamic
/api/v1/assessments/current/steps/[step]   dynamic
/api/v1/assessments/current/submit   dynamic
/api/v1/assessments/current/result   dynamic
/api/v1/subscriptions/checkout   dynamic
/api/v1/pay             dynamic
```

### 5. Playwright E2E

Command:

```bash
node scripts/e2e.mjs
```

The runner provisions a disposable PostgreSQL database, applies migrations,
seeds the two demo fixtures, builds the production app, starts it on a free
port and runs Chromium.

```text
ok 1 [chromium] › tests/e2e/funnel.spec.ts ... full funnel: persist, resume after refresh, gated preview, pay, full result
ok 2 [chromium] › tests/e2e/funnel.spec.ts ... seeded demo sessions show gated preview vs unlocked result
2 passed (18.9s)
```

Test 1 also captures the real `/api/v1/assessments/current/result` response
before pay and asserts that `tier = preview` and that `details`, `targetDate`,
`projection`, `dailyCalorieTargetKcal`, `bmrKcal`, and `tdeeKcal` are absent.

### 6. Public deployment check (Netlify + Neon)

Production: <https://chuheng-health-assessment.netlify.app> — Netlify Next.js
Runtime, Neon PostgreSQL (AWS us-east-1), visibility Public. The same source is
also deployed on Vercel (<https://chuheng-health-assessment.vercel.app>), but
`*.vercel.app` is unreachable from mainland China, so the Netlify URL is the
public one.

Checks run against the public URL on 2026-12-26 (Asia/Shanghai):

- `GET /` → `200`; the landing page renders in Chrome.
- `POST /api/v1/sessions` → `201`, sets the `ch_session` HttpOnly cookie.
- Seeded demo sessions, `GET /api/v1/assessments/current/result`:

```text
unpaid = 200, tier=preview, no details
paid   = 200, tier=premium, details present
```

- A fresh API replay returned:

```text
1. Session created
2. Seven steps saved, version=7
3. Submitted
4. Preview: {"bmi":23.88,"bmiCategory":"normal","dailyCalorieRangeKcal":{"min":1600,"max":1800}}
5. Checkout created: payment=... amount=3900 CNY
6. Paid: subscription=active right away
7. Premium unlocked: dailyCalories=1700 targetDate=2027-05-08 weeks=19
API flow completed successfully.
```

- The browser UI (landing page) was opened on the public URL; the complete
  funnel is covered by Playwright E2E in CI. Desktop and 390×844 mobile QA
  during development reported 0px horizontal overflow on landing, quiz,
  preview, pay modal and premium result.

### 7. Postman collection

Command:

```bash
pnpm dlx newman run docs/postman_collection.json --env-var baseUrl=http://localhost:3000
```

Result:

```text
requests 16, test-scripts 16, assertions 20, failed 0
```

Newman initially failed the unpaid fixture assertion because the fresh-session
cookie from the first folder was still in the jar and overrode the explicit
fixture Cookie header. The collection was corrected to run the explicit-cookie
demo sessions before the fresh-session funnel; the full collection then passed.

### 8. GitHub Actions

- Commit `a12b59c` (README and deployment docs update): [run 51926327685](https://github.com/knight-hue/chuheng-health-assessment/actions/runs/51926327685) — `quality` and `e2e` both success.
- Commit `ccf6396` (initial import): [run 51911642758](https://github.com/knight-hue/chuheng-health-assessment/actions/runs/51911642758) — both jobs success.
- Workflow: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).

## Not covered by this record

- Real payment-provider integration, load testing, refunds/renewals.
- Safari/Firefox browser matrix and a full WCAG audit.
- Independent tests for RLS beyond the CHECK/index/API checks listed above.
