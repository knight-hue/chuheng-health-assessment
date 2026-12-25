import type {
  AnswerValues,
  BmiCategory,
  PlanCode,
  PlanFlag,
  ProjectionPoint,
  StepKey,
} from "./types";

export type AssessmentState = {
  id: string;
  status: "draft" | "completed";
  version: number;
  schemaVersion: number;
  answers: AnswerValues;
  progress: {
    completedSteps: StepKey[];
    nextStep: StepKey | null;
    canSubmit: boolean;
  };
  completedAt: string | null;
  resultAvailable: boolean;
};

export type SessionInfo = {
  id: string;
  expiresAt: string;
};

export type PaywallView = {
  planCode: PlanCode;
  price: { amountCents: number; currency: string };
  benefits: string[];
};

export type ResultSummary = {
  bmi: number;
  bmiCategory: BmiCategory;
  dailyCalorieRangeKcal: { min: number; max: number } | null;
};

export type ResultDetails = {
  dailyCalorieTargetKcal: number | null;
  bmrKcal: number;
  tdeeKcal: number;
  targetWeightKg: number;
  targetDate: string | null;
  estimatedWeeks: number | null;
  weeklyRateKg: number | null;
  planFlags: PlanFlag[];
  projection: ProjectionPoint[];
  algorithmVersion: string;
};

export type PreviewResultView = {
  tier: "preview";
  computedAt: string;
  summary: ResultSummary;
  paywall: PaywallView;
};

export type PremiumResultView = {
  tier: "premium";
  computedAt: string;
  summary: ResultSummary;
  details: ResultDetails;
};

export type ResultView = PreviewResultView | PremiumResultView;

export type CheckoutView = {
  paymentId: string;
  planCode: PlanCode;
  amount: { amountCents: number; currency: string };
  status: "pending";
};

export type PayView = {
  paymentId: string;
  paymentStatus: "succeeded";
  subscription: {
    status: "active" | "expired";
    currentPeriodEnd: string | null;
  };
  alreadyPaid: boolean;
};

export type ApiSuccess<T> = { data: T };

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
};
