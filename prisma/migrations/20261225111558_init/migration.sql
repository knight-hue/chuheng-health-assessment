-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('female', 'male');

-- CreateEnum
CREATE TYPE "Goal" AS ENUM ('lose_weight', 'gain_weight', 'maintain_weight');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('draft', 'completed');

-- CreateEnum
CREATE TYPE "BmiCategory" AS ENUM ('underweight', 'normal', 'overweight', 'obese');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('pending', 'active', 'expired', 'canceled');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('pending', 'succeeded', 'failed');

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('mock');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessments" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "schema_version" INTEGER NOT NULL DEFAULT 1,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "gender" "Gender",
    "goal" "Goal",
    "age_years" SMALLINT,
    "height_cm" DECIMAL(5,1),
    "weight_kg" DECIMAL(5,1),
    "target_weight_kg" DECIMAL(5,1),
    "exercise_days_per_week" SMALLINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_results" (
    "id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "algorithm_version" TEXT NOT NULL,
    "bmi" DECIMAL(5,2) NOT NULL,
    "bmi_category" "BmiCategory" NOT NULL,
    "bmr_kcal" INTEGER NOT NULL,
    "tdee_kcal" INTEGER NOT NULL,
    "daily_calorie_target" INTEGER,
    "target_date" DATE,
    "estimated_weeks" INTEGER,
    "weekly_rate_kg" DECIMAL(4,2),
    "projection" JSONB NOT NULL,
    "plan_flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "computed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assessment_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "plan_code" TEXT NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'pending',
    "current_period_start" TIMESTAMPTZ(6),
    "current_period_end" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'pending',
    "provider" "PaymentProvider" NOT NULL DEFAULT 'mock',
    "provider_payment_id" TEXT,
    "paid_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_token_hash_key" ON "auth_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions"("user_id");

-- CreateIndex
CREATE INDEX "auth_sessions_expires_at_idx" ON "auth_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "assessments_user_id_status_idx" ON "assessments"("user_id", "status");

-- CreateIndex
CREATE INDEX "assessments_user_id_created_at_idx" ON "assessments"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_results_assessment_id_key" ON "assessment_results"("assessment_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_user_id_key" ON "subscriptions"("user_id");

-- CreateIndex
CREATE INDEX "payments_subscription_id_status_idx" ON "payments"("subscription_id", "status");

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_results" ADD CONSTRAINT "assessment_results_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Defensive database invariants. The application validates first; these
-- constraints make it impossible to persist obviously invalid health or
-- payment data even if a future code path bypasses the service layer.
ALTER TABLE "assessments"
  ADD CONSTRAINT "assessments_revision_nonnegative" CHECK ("revision" >= 0),
  ADD CONSTRAINT "assessments_age_range" CHECK ("age_years" IS NULL OR ("age_years" BETWEEN 18 AND 100)),
  ADD CONSTRAINT "assessments_height_range" CHECK ("height_cm" IS NULL OR ("height_cm" BETWEEN 100 AND 250)),
  ADD CONSTRAINT "assessments_weight_range" CHECK ("weight_kg" IS NULL OR ("weight_kg" BETWEEN 25 AND 350)),
  ADD CONSTRAINT "assessments_target_weight_range" CHECK ("target_weight_kg" IS NULL OR ("target_weight_kg" BETWEEN 25 AND 350)),
  ADD CONSTRAINT "assessments_exercise_days_range" CHECK ("exercise_days_per_week" IS NULL OR ("exercise_days_per_week" BETWEEN 0 AND 7)),
  ADD CONSTRAINT "assessments_completed_has_answers" CHECK (
    "status" = 'draft' OR (
      "completed_at" IS NOT NULL
      AND "gender" IS NOT NULL
      AND "goal" IS NOT NULL
      AND "age_years" IS NOT NULL
      AND "height_cm" IS NOT NULL
      AND "weight_kg" IS NOT NULL
      AND "target_weight_kg" IS NOT NULL
      AND "exercise_days_per_week" IS NOT NULL
    )
  );

ALTER TABLE "assessment_results"
  ALTER COLUMN "plan_flags" SET NOT NULL,
  ADD CONSTRAINT "assessment_results_bmi_positive" CHECK ("bmi" > 0),
  ADD CONSTRAINT "assessment_results_bmr_positive" CHECK ("bmr_kcal" > 0),
  ADD CONSTRAINT "assessment_results_tdee_positive" CHECK ("tdee_kcal" > 0),
  ADD CONSTRAINT "assessment_results_tdee_gt_bmr" CHECK ("tdee_kcal" > "bmr_kcal"),
  ADD CONSTRAINT "assessment_results_daily_target_positive" CHECK ("daily_calorie_target" IS NULL OR "daily_calorie_target" > 0),
  ADD CONSTRAINT "assessment_results_weeks_nonnegative" CHECK ("estimated_weeks" IS NULL OR "estimated_weeks" >= 0),
  ADD CONSTRAINT "assessment_results_weekly_rate_nonnegative" CHECK ("weekly_rate_kg" IS NULL OR "weekly_rate_kg" >= 0),
  ADD CONSTRAINT "assessment_results_projection_array" CHECK (jsonb_typeof("projection") = 'array');

ALTER TABLE "subscriptions"
  ADD CONSTRAINT "subscriptions_plan_nonempty" CHECK (length("plan_code") > 0),
  ADD CONSTRAINT "subscriptions_active_has_period" CHECK (
    "status" <> 'active' OR (
      "current_period_start" IS NOT NULL
      AND "current_period_end" IS NOT NULL
      AND "current_period_end" > "current_period_start"
    )
  );

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_positive" CHECK ("amount_cents" > 0),
  ADD CONSTRAINT "payments_currency_iso" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "payments_succeeded_has_paid_at" CHECK ("status" <> 'succeeded' OR "paid_at" IS NOT NULL);

-- A user may re-take an assessment in the future but can only have one draft
-- at a time. This is a partial unique index, so it cannot be expressed in the
-- Prisma schema directly.
CREATE UNIQUE INDEX "assessments_one_draft_per_user_idx"
  ON "assessments" ("user_id")
  WHERE "status" = 'draft';

-- A subscription can have many historical payments but only one open checkout.
CREATE UNIQUE INDEX "payments_one_pending_per_subscription_idx"
  ON "payments" ("subscription_id")
  WHERE "status" = 'pending';

-- Supabase exposes PostgREST with anon/authenticated roles. All access in this
-- project goes through server-side Prisma, and RLS with no policies ensures a
-- misconfigured client-side Supabase key cannot read these tables directly.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "auth_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assessments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assessment_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
