"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  Flame,
  HeartPulse,
  Info,
  Leaf,
  LoaderCircle,
  Minus,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

import { Brand } from "@/components/Brand";
import { LIMITS } from "@/domain/limits";
import { STEP_INDEX, STEP_LABELS } from "@/domain/steps";
import type { AssessmentState } from "@/domain/contracts";
import { STEP_KEYS, type Gender, type Goal, type StepKey } from "@/domain/types";
import {
  ApiError,
  apiErrorDetailsMessages,
  getCurrentAssessment,
  saveStep,
  startSession,
  submitAssessment,
} from "@/lib/api-client";

type FormState = {
  gender: Gender | null;
  goal: Goal | null;
  age: string;
  height: string;
  weight: string;
  targetWeight: string;
  activity: number | null;
};

const STEP_COPY: Record<StepKey, { title: string; description: string }> = {
  gender: {
    title: "先认识一下你。",
    description: "基础代谢公式需要使用生理性别。它只用于本次估算，不会用在别处。",
  },
  goal: {
    title: "你现在最想改变什么？",
    description: "没有标准答案。选一个最接近你此刻真实想法的。",
  },
  age: {
    title: "你的年龄是？",
    description: "年龄会影响基础代谢的估算，仅此而已。",
  },
  height: {
    title: "你的身高是？",
    description: "用于计算 BMI 和每日能量消耗。",
  },
  weight: {
    title: "你现在的体重是？",
    description: "不需要非常精确，建议使用最近一次晨起称重的结果。",
  },
  "target-weight": {
    title: "你希望达到的体重是？",
    description: "我们会检查它与目标方向、BMI 安全范围是否一致。",
  },
  activity: {
    title: "你每周大概运动几天？",
    description: "包括步行、通勤、跑步和力量训练。",
  },
};

const GOAL_OPTIONS: Array<{
  value: Goal;
  title: string;
  description: string;
  icon: typeof TrendingDown;
}> = [
  {
    value: "lose_weight",
    title: "减脂，让身体更轻盈",
    description: "想降低体重，改善体态和精力",
    icon: TrendingDown,
  },
  {
    value: "gain_weight",
    title: "增重，让身体更有力量",
    description: "想增加体重，或配合力量训练增肌",
    icon: TrendingUp,
  },
  {
    value: "maintain_weight",
    title: "维持，把健康稳住",
    description: "对现在的体重满意，想保持住",
    icon: Minus,
  },
];

const ACTIVITY_LABELS: Array<{ range: string; title: string; description: string }> = [
  { range: "0", title: "几乎不运动", description: "以日常通勤和家务活动为主" },
  { range: "1–2", title: "轻量活动", description: "每周有少量散步或轻运动" },
  { range: "3–4", title: "规律运动", description: "每周有固定的运动安排" },
  { range: "5–6", title: "活跃", description: "训练频率较高" },
  { range: "7", title: "每天", description: "几乎每天都有训练或高强度活动" },
];

function emptyForm(assessment?: AssessmentState | null): FormState {
  return {
    gender: assessment?.answers.gender ?? null,
    goal: assessment?.answers.goal ?? null,
    age: assessment?.answers.ageYears?.toString() ?? "",
    height: assessment?.answers.heightCm?.toString() ?? "",
    weight: assessment?.answers.weightKg?.toString() ?? "",
    targetWeight: assessment?.answers.targetWeightKg?.toString() ?? "",
    activity: assessment?.answers.exerciseDaysPerWeek ?? null,
  };
}

function currentStepFromAssessment(assessment: AssessmentState): StepKey {
  return assessment.progress.nextStep ?? "activity";
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return apiErrorDetailsMessages(error)[0] ?? error.message ?? fallback;
  }
  return fallback;
}

function parseInteger(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d{1,3}$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseOneDecimal(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d{1,3}(\.\d)?$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function buildStepPayload(
  step: StepKey,
  form: FormState,
  assessment: AssessmentState,
): { data: Record<string, unknown> } | { error: string } {
  switch (step) {
    case "gender":
      return form.gender
        ? { data: { gender: form.gender } }
        : { error: "请选择一项，帮助我们估算基础代谢。" };
    case "goal":
      return form.goal
        ? { data: { goal: form.goal } }
        : { error: "请选择一个最接近你此刻想法的目标。" };
    case "age": {
      const age = parseInteger(form.age);
      if (
        age === null ||
        age < LIMITS.ageYears.min ||
        age > LIMITS.ageYears.max
      ) {
        return {
          error: `请输入 ${LIMITS.ageYears.min}–${LIMITS.ageYears.max} 之间的整数年龄。`,
        };
      }
      return { data: { ageYears: age } };
    }
    case "height": {
      const height = parseOneDecimal(form.height);
      if (
        height === null ||
        height < LIMITS.heightCm.min ||
        height > LIMITS.heightCm.max
      ) {
        return {
          error: `请输入 ${LIMITS.heightCm.min}–${LIMITS.heightCm.max} cm 之间的身高，最多一位小数。`,
        };
      }
      return { data: { heightCm: height } };
    }
    case "weight": {
      const weight = parseOneDecimal(form.weight);
      if (
        weight === null ||
        weight < LIMITS.weightKg.min ||
        weight > LIMITS.weightKg.max
      ) {
        return {
          error: `请输入 ${LIMITS.weightKg.min}–${LIMITS.weightKg.max} kg 之间的体重，最多一位小数。`,
        };
      }
      return { data: { weightKg: weight } };
    }
    case "target-weight": {
      if (assessment.answers.goal === "maintain_weight") {
        if (assessment.answers.weightKg === null) {
          return { error: "请先填写当前体重。" };
        }
        return { data: { targetWeightKg: assessment.answers.weightKg } };
      }
      const target = parseOneDecimal(form.targetWeight);
      if (
        target === null ||
        target < LIMITS.targetWeightKg.min ||
        target > LIMITS.targetWeightKg.max
      ) {
        return {
          error: `请输入 ${LIMITS.targetWeightKg.min}–${LIMITS.targetWeightKg.max} kg 之间的目标体重，最多一位小数。`,
        };
      }
      return { data: { targetWeightKg: target } };
    }
    case "activity":
      return form.activity !== null &&
        form.activity >= LIMITS.exerciseDaysPerWeek.min &&
        form.activity <= LIMITS.exerciseDaysPerWeek.max
        ? { data: { exerciseDaysPerWeek: form.activity } }
        : { error: "请选择每周运动的天数。" };
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function FullPageMessage({
  title,
  message,
  primaryLabel,
  onPrimary,
  secondaryHref,
  secondaryLabel,
}: {
  title: string;
  message: string;
  primaryLabel: string;
  onPrimary: () => void;
  secondaryHref?: string;
  secondaryLabel?: string;
}) {
  return (
    <div className="quiz-page">
      <main id="main" className="status-page">
        <div className="status-card">
          <Brand />
          <div className="status-mark">
            <Info size={26} aria-hidden="true" />
          </div>
          <p className="kicker">ONE SMALL PAUSE</p>
          <h1>{title}</h1>
          <p>{message}</p>
          <div className="status-actions">
            <button type="button" className="btn btn-primary" onClick={onPrimary}>
              {primaryLabel}
            </button>
            {secondaryHref && secondaryLabel ? (
              <Link href={secondaryHref} className="quiet-link">
                {secondaryLabel}
              </Link>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}

function AnalyzingView({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <div className="quiz-page analyzing-page" data-testid="analyzing">
      <header className="quiz-mobile-header">
        <Brand />
      </header>
      <main id="main" className="analyzing-main">
        <div className="analyzing-orb" aria-hidden="true">
          <span className="orb-ring orb-ring-one" />
          <span className="orb-ring orb-ring-two" />
          <span className="orb-core">
            <Leaf size={30} strokeWidth={1.6} />
          </span>
        </div>
        <p className="kicker">BRINGING IT TOGETHER</p>
        <h1>
          {error ? (
            "计划还差最后一步。"
          ) : (
            <>
              正在把你的答案，
              <br />
              变成一份计划。
            </>
          )}
        </h1>
        {error ? (
          <>
            <p className="analyzing-lede">{error}</p>
            <div className="analyzing-actions">
              <button type="button" className="btn btn-primary" onClick={onRetry}>
                再试一次
                <ArrowRight size={18} aria-hidden="true" />
              </button>
              <Link href="/" className="quiet-link">
                返回首页
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="analyzing-lede">
              我们正在根据你的基础代谢、活动量和目标，计算每日摄入与预计节奏。
            </p>
            <div className="analyzing-steps" aria-hidden="true">
              <span>
                <i>01</i> 读取基础代谢
              </span>
              <span>
                <i>02</i> 计算每日消耗
              </span>
              <span>
                <i>03</i> 生成 12 周趋势
              </span>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

export function QuizExperience() {
  const router = useRouter();
  const [assessment, setAssessment] = useState<AssessmentState | null>(null);
  const [activeStep, setActiveStep] = useState<StepKey>("gender");
  const [form, setForm] = useState<FormState>(emptyForm());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resumed, setResumed] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const stepCopy = useMemo(() => {
    if (activeStep === "target-weight" && form.goal === "maintain_weight") {
      return {
        title: "保持现在的体重。",
        description: "你的目标与当下的状态一致。确认后，我们会把它写入你的计划。",
      };
    }
    return STEP_COPY[activeStep];
  }, [activeStep, form.goal]);

  const beginSubmit = useCallback(
    async (version: number) => {
      setAnalyzing(true);
      setSubmitError(null);
      setFormError(null);
      try {
        const [result] = await Promise.all([
          submitAssessment(version),
          wait(1000),
        ]);
        if (result.assessment.status === "completed") {
          router.replace("/result");
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setAnalyzing(false);
          setAssessment(null);
          setLoadError("会话已过期，请重新开始测评。");
          return;
        }
        if (
          error instanceof ApiError &&
          (error.code === "VERSION_CONFLICT" ||
            error.code === "ASSESSMENT_INCOMPLETE" ||
            error.code === "VALIDATION_ERROR")
        ) {
          try {
            const fresh = await getCurrentAssessment();
            if (fresh.assessment.status === "completed") {
              router.replace("/result");
              return;
            }
            setAssessment(fresh.assessment);
            setActiveStep(currentStepFromAssessment(fresh.assessment));
            setAnalyzing(false);
            setFormError("进度已在其他地方更新，已为你同步，请再确认一次。");
            return;
          } catch {
            // Fall through to the retry state if resyncing also fails.
          }
        }
        setSubmitError(
          errorText(error, "生成计划时遇到问题，请稍后重试。你的答案已经保存。"),
        );
      }
    },
    [router],
  );

  const loadSession = useCallback(async () => {
    try {
      const data = await startSession();
      if (data.assessment.status === "completed") {
        router.replace("/result");
        return;
      }
      setAssessment(data.assessment);
      setActiveStep(currentStepFromAssessment(data.assessment));
      setForm(emptyForm(data.assessment));
      setResumed(data.assessment.version > 0);
      if (
        data.assessment.progress.nextStep === null &&
        data.assessment.progress.canSubmit
      ) {
        void beginSubmit(data.assessment.version);
      }
    } catch (error) {
      setLoadError(
        error instanceof ApiError
          ? error.message
          : "暂时无法建立你的测评会话，请稍后重试。",
      );
    } finally {
      setLoading(false);
    }
  }, [router, beginSubmit]);

  useEffect(() => {
    // Client-only bootstrap: state updates happen after an awaited network
    // request, not synchronously during this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!assessment || analyzing) return;
    // The form is hydrated from the server-authoritative assessment whenever
    // the active step or the saved state changes. Every field is independently
    // editable, so this is intentionally a client state synchronization.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm(emptyForm(assessment));
  }, [activeStep, assessment, analyzing]);

  const stepIndex = STEP_INDEX[activeStep];

  const handleBack = () => {
    if (stepIndex === 0 || saving) return;
    setFormError(null);
    setActiveStep(STEP_KEYS[stepIndex - 1] ?? "gender");
  };

  const handleContinue = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!assessment || saving || analyzing) return;
    setFormError(null);

    if (
      activeStep === "target-weight" &&
      form.goal === "maintain_weight" &&
      assessment.answers.weightKg === null
    ) {
      setFormError("请先填写当前体重。");
      return;
    }

    const built = buildStepPayload(activeStep, form, assessment);
    if ("error" in built) {
      setFormError(built.error);
      return;
    }

    setSaving(true);
    try {
      const result = await saveStep(activeStep, built.data, assessment.version);
      setAssessment(result.assessment);
      setResumed(false);
      if (result.assessment.progress.nextStep) {
        setActiveStep(result.assessment.progress.nextStep);
      } else if (result.assessment.progress.canSubmit) {
        await beginSubmit(result.assessment.version);
      }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          setAssessment(null);
          setLoadError("会话已过期，请重新开始测评。");
          return;
        }
        if (error.status === 409) {
          try {
            const fresh = await getCurrentAssessment();
            if (fresh.assessment.status === "completed") {
              router.replace("/result");
              return;
            }
            setAssessment(fresh.assessment);
            setActiveStep(currentStepFromAssessment(fresh.assessment));
            setFormError("进度已在其他地方更新，已为你同步，请再确认一次。");
          } catch {
            setFormError(error.message);
          }
          return;
        }
        setFormError(errorText(error, "保存失败，请稍后重试。"));
      } else {
        setFormError("保存失败，请检查网络后重试。");
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="quiz-page">
        <main id="main" className="status-page">
          <div className="status-card loading-card">
            <Brand />
            <div className="loader-ring" aria-hidden="true" />
            <p>正在准备你的测评…</p>
          </div>
        </main>
      </div>
    );
  }

  if (loadError && !assessment) {
    return (
      <FullPageMessage
        title="我们可以重新开始。"
        message={loadError}
        primaryLabel="再试一次"
        onPrimary={() => {
          setLoading(true);
          setLoadError(null);
          void loadSession();
        }}
        secondaryHref="/"
        secondaryLabel="返回首页"
      />
    );
  }

  if (!assessment) {
    return (
      <div className="quiz-page">
        <main id="main" className="status-page">
          <div className="status-card loading-card">
            <Brand />
            <div className="loader-ring" aria-hidden="true" />
            <p>正在前往你的结果…</p>
          </div>
        </main>
      </div>
    );
  }

  if (analyzing) {
    return (
      <AnalyzingView
        error={submitError}
        onRetry={() => void beginSubmit(assessment.version)}
      />
    );
  }

  const isLastStep = activeStep === "activity";
  const isMaintainTarget =
    activeStep === "target-weight" && assessment.answers.goal === "maintain_weight";

  return (
    <div className="quiz-page">
      <aside className="quiz-aside">
        <div className="quiz-aside-top">
          <Brand />
        </div>
        <div className="quiz-aside-copy">
          <p className="kicker kicker-light">A SMALL CHECK-IN</p>
          <h1>
            给身体 2 分钟，
            <br />
            换一份清醒的计划。
          </h1>
          <p>
            7 个问题，没有对错。我们会把每一步都保存好，你随时可以关掉页面再回来。
          </p>
        </div>
        <div className="aside-quote">
          <Leaf size={20} aria-hidden="true" />
          <p>不追求完美的一天，只建立一个能重复的节奏。</p>
        </div>
      </aside>

      <div className="quiz-main-wrap">
        <header className="quiz-mobile-header">
          <Brand />
        </header>

        <main id="main" className="quiz-main">
          <div className="quiz-topbar">
            <div className="quiz-progress-copy">
              <span>你的测评</span>
              <strong>
                {String(stepIndex + 1).padStart(2, "0")}
                <i>/ {String(STEP_KEYS.length).padStart(2, "0")}</i>
              </strong>
            </div>
            <Link href="/" className="quiet-link quiz-exit">
              暂时离开
            </Link>
          </div>

          <div className="quiz-progress" aria-hidden="true">
            {STEP_KEYS.map((step, index) => (
              <span
                key={step}
                className={
                  index < stepIndex
                    ? "progress-segment done"
                    : index === stepIndex
                      ? "progress-segment current"
                      : "progress-segment"
                }
              />
            ))}
          </div>

          {resumed ? (
            <div className="resume-pill">
              <Sparkles size={14} aria-hidden="true" />
              已恢复上次的进度
            </div>
          ) : null}

          <section
            key={activeStep}
            className="quiz-step-card"
            aria-live="polite"
            data-testid="quiz-step"
          >
            <div className="quiz-step-heading">
              <p className="step-label">{STEP_LABELS[activeStep]}</p>
              <h2>{stepCopy.title}</h2>
              <p>{stepCopy.description}</p>
            </div>

            <form onSubmit={handleContinue} noValidate>
              {activeStep === "gender" ? (
                <fieldset className="choice-fieldset">
                  <legend className="sr-only">选择生理性别</legend>
                  <div className="choice-grid two-up">
                    {(
                      [
                        {
                          value: "female",
                          label: "女性",
                          note: "使用女性代谢估算系数",
                        },
                        {
                          value: "male",
                          label: "男性",
                          note: "使用男性代谢估算系数",
                        },
                      ] as const
                    ).map((option) => {
                      const selected = form.gender === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          className={`choice-card ${selected ? "selected" : ""}`}
                          aria-pressed={selected}
                          onClick={() =>
                            setForm((previous) => ({
                              ...previous,
                              gender: option.value,
                            }))
                          }
                          data-testid={`choice-${option.value}`}
                        >
                          <span className="choice-check" aria-hidden="true">
                            <Check size={15} />
                          </span>
                          <strong>{option.label}</strong>
                          <small>{option.note}</small>
                        </button>
                      );
                    })}
                  </div>
                  <p className="field-note">
                    <Info size={15} aria-hidden="true" />
                    生理性别只用于代谢公式。我们不会把它用于别处。
                  </p>
                </fieldset>
              ) : null}

              {activeStep === "goal" ? (
                <fieldset className="choice-fieldset">
                  <legend className="sr-only">选择目标</legend>
                  <div className="choice-grid goal-grid">
                    {GOAL_OPTIONS.map((option) => {
                      const Icon = option.icon;
                      const selected = form.goal === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          className={`choice-card goal-choice ${selected ? "selected" : ""}`}
                          aria-pressed={selected}
                          onClick={() =>
                            setForm((previous) => ({
                              ...previous,
                              goal: option.value,
                            }))
                          }
                          data-testid={`choice-${option.value}`}
                        >
                          <span className="choice-icon" aria-hidden="true">
                            <Icon size={20} strokeWidth={1.7} />
                          </span>
                          <span className="goal-choice-copy">
                            <strong>{option.title}</strong>
                            <small>{option.description}</small>
                          </span>
                          <span className="choice-check" aria-hidden="true">
                            <Check size={15} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ) : null}

              {activeStep === "age" ? (
                <div className="numeric-field">
                  <label htmlFor="ageYears" className="sr-only">
                    年龄
                  </label>
                  <div className="numeric-input-wrap">
                    <input
                      id="ageYears"
                      name="ageYears"
                      type="number"
                      inputMode="numeric"
                      min={LIMITS.ageYears.min}
                      max={LIMITS.ageYears.max}
                      step={1}
                      placeholder="30"
                      value={form.age}
                      onChange={(event) =>
                        setForm((previous) => ({
                          ...previous,
                          age: event.target.value,
                        }))
                      }
                      autoComplete="off"
                      data-testid="input-ageYears"
                    />
                    <span className="unit">岁</span>
                  </div>
                  <p className="field-note">
                    <Info size={15} aria-hidden="true" />
                    我们只接受 {LIMITS.ageYears.min}–{LIMITS.ageYears.max} 岁之间的成年人。
                  </p>
                </div>
              ) : null}

              {activeStep === "height" ? (
                <div className="numeric-field">
                  <label htmlFor="heightCm" className="sr-only">
                    身高
                  </label>
                  <div className="numeric-input-wrap">
                    <input
                      id="heightCm"
                      name="heightCm"
                      type="number"
                      inputMode="decimal"
                      min={LIMITS.heightCm.min}
                      max={LIMITS.heightCm.max}
                      step={0.1}
                      placeholder="165.0"
                      value={form.height}
                      onChange={(event) =>
                        setForm((previous) => ({
                          ...previous,
                          height: event.target.value,
                        }))
                      }
                      autoComplete="off"
                      data-testid="input-heightCm"
                    />
                    <span className="unit">cm</span>
                  </div>
                  <p className="field-note">
                    <Info size={15} aria-hidden="true" />
                    范围 {LIMITS.heightCm.min}–{LIMITS.heightCm.max} cm，最多一位小数。
                  </p>
                </div>
              ) : null}

              {activeStep === "weight" ? (
                <div className="numeric-field">
                  <label htmlFor="weightKg" className="sr-only">
                    当前体重
                  </label>
                  <div className="numeric-input-wrap">
                    <input
                      id="weightKg"
                      name="weightKg"
                      type="number"
                      inputMode="decimal"
                      min={LIMITS.weightKg.min}
                      max={LIMITS.weightKg.max}
                      step={0.1}
                      placeholder="65.0"
                      value={form.weight}
                      onChange={(event) =>
                        setForm((previous) => ({
                          ...previous,
                          weight: event.target.value,
                        }))
                      }
                      autoComplete="off"
                      data-testid="input-weightKg"
                    />
                    <span className="unit">kg</span>
                  </div>
                  <p className="field-note">
                    <Info size={15} aria-hidden="true" />
                    我们只接受 {LIMITS.weightKg.min}–{LIMITS.weightKg.max} kg 之间的数值。
                  </p>
                </div>
              ) : null}

              {activeStep === "target-weight" ? (
                isMaintainTarget ? (
                  <div className="maintain-card">
                    <span className="maintain-icon">
                      <HeartPulse size={22} aria-hidden="true" />
                    </span>
                    <div>
                      <p>保持当前体重</p>
                      <strong>{assessment.answers.weightKg ?? "—"} kg</strong>
                      <small>你的目标与当下的状态一致，不需要再设定一个不同的数字。</small>
                    </div>
                  </div>
                ) : (
                  <div className="numeric-field">
                    <label htmlFor="targetWeightKg" className="sr-only">
                      目标体重
                    </label>
                    <div className="numeric-input-wrap">
                      <input
                        id="targetWeightKg"
                        name="targetWeightKg"
                        type="number"
                        inputMode="decimal"
                        min={LIMITS.targetWeightKg.min}
                        max={LIMITS.targetWeightKg.max}
                        step={0.1}
                        placeholder="58.0"
                        value={form.targetWeight}
                        onChange={(event) =>
                          setForm((previous) => ({
                            ...previous,
                            targetWeight: event.target.value,
                          }))
                        }
                        autoComplete="off"
                        data-testid="input-targetWeightKg"
                      />
                      <span className="unit">kg</span>
                    </div>
                    <p className="field-note">
                      <Info size={15} aria-hidden="true" />
                      当前体重 {assessment.answers.weightKg ?? "—"} kg。目标需要与你的方向一致。
                    </p>
                  </div>
                )
              ) : null}

              {activeStep === "activity" ? (
                <fieldset className="activity-fieldset">
                  <legend className="sr-only">每周运动天数</legend>
                  <div className="activity-scale" role="radiogroup" aria-label="每周运动天数">
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((day) => {
                      const selected = form.activity === day;
                      return (
                        <button
                          key={day}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={`day-pill ${selected ? "selected" : ""}`}
                          onClick={() =>
                            setForm((previous) => ({
                              ...previous,
                              activity: day,
                            }))
                          }
                          data-testid={`activity-${day}`}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                  <div className="activity-scale-labels" aria-hidden="true">
                    <span>0 天</span>
                    <span>7 天</span>
                  </div>
                  <div className="activity-summary">
                    <span className="activity-summary-icon">
                      <Flame size={19} aria-hidden="true" />
                    </span>
                    <div>
                      <strong>
                        {form.activity === null
                          ? "选择每周运动天数"
                          : `每周 ${form.activity} 天`}
                      </strong>
                      <small>
                        {form.activity === null
                          ? "这会帮助我们估算你的每日能量消耗。"
                          : ACTIVITY_LABELS[
                              form.activity === 0
                                ? 0
                                : form.activity <= 2
                                  ? 1
                                  : form.activity <= 4
                                    ? 2
                                    : form.activity <= 6
                                      ? 3
                                      : 4
                            ]?.description}
                      </small>
                    </div>
                  </div>
                  <p className="field-note">
                    <Info size={15} aria-hidden="true" />
                    包括步行、通勤、跑步和力量训练。不需要算得很精确。
                  </p>
                </fieldset>
              ) : null}

              {formError ? (
                <div className="form-error" role="alert" data-testid="form-error">
                  <Info size={17} aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              ) : null}

              <div className="quiz-actions">
                {stepIndex > 0 ? (
                  <button
                    type="button"
                    className="btn btn-text"
                    onClick={handleBack}
                    disabled={saving}
                    data-testid="back-button"
                  >
                    <ArrowLeft size={17} aria-hidden="true" />
                    上一步
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  className="btn btn-primary btn-large quiz-continue"
                  disabled={saving}
                  data-testid="continue-button"
                >
                  {saving ? (
                    <LoaderCircle className="spin" size={19} aria-hidden="true" />
                  ) : null}
                  {saving
                    ? "正在保存…"
                    : isLastStep
                      ? "生成我的计划"
                      : "继续"}
                  {!saving ? <ArrowRight size={19} aria-hidden="true" /> : null}
                </button>
              </div>
            </form>

            <div className="quiz-trust-row">
              <span>
                <ShieldCheck size={15} aria-hidden="true" />
                每完成一步都会自动保存
              </span>
              <span>
                <Clock3 size={15} aria-hidden="true" />
                大约还剩 {Math.max(0, STEP_KEYS.length - stepIndex - 1)} 步
              </span>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
