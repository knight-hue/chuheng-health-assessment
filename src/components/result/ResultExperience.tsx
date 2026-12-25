"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  CalendarDays,
  ChartSpline,
  Check,
  CircleCheck,
  Clock3,
  CreditCard,
  Flame,
  HeartPulse,
  Info,
  Leaf,
  LoaderCircle,
  LockKeyhole,
  PartyPopper,
  Scale,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  X,
} from "lucide-react";

import { Brand } from "@/components/Brand";
import { TrendChart } from "@/components/result/TrendChart";
import type {
  CheckoutView,
  PreviewResultView,
  PremiumResultView,
  ResultView,
} from "@/domain/contracts";
import type { BmiCategory, PlanFlag } from "@/domain/types";
import {
  ApiError,
  createCheckout,
  getResult,
  pay as payApi,
} from "@/lib/api-client";

const BMI_LABELS: Record<BmiCategory, string> = {
  underweight: "偏轻",
  normal: "健康范围",
  overweight: "偏高",
  obese: "需要关注",
};

const BMI_COPY: Record<BmiCategory, string> = {
  underweight: "你的 BMI 低于常见健康区间。比起继续减少，更重要的是把营养和力量补回来。",
  normal: "你的 BMI 位于常见健康区间。接下来要关注的，是节奏和可持续性。",
  overweight: "你的 BMI 略高于常见健康区间。不用急，把重点放在稳定、可重复的节奏上。",
  obese: "你的 BMI 位于需要关注的区间。建议在开始任何强度较高的计划前，先咨询专业人士。",
};

const FLAG_COPY: Record<PlanFlag, string> = {
  CALORIE_FLOOR_APPLIED: "为保证安全，每日摄入已应用热量下限。",
  NO_SAFE_DEFICIT: "以当前数据，无法形成安全的热量缺口。",
  REQUIRES_PROFESSIONAL_REVIEW: "估算代谢偏低，建议先由专业人士评估。",
};

function formatPrice(amountCents: number, currency: string): string {
  const amount = amountCents / 100;
  const formatted =
    amount % 1 === 0 ? amount.toFixed(0) : amount.toFixed(2);
  if (currency === "CNY") return `¥${formatted}`;
  return `${currency} ${formatted}`;
}

function formatDateDot(date: string): string {
  const [year, month, day] = date.split("-");
  return `${year}.${month}.${day}`;
}

function formatDateChinese(date: string): string {
  const [year, month, day] = date.split("-");
  return `${year} 年 ${Number(month)} 月 ${Number(day)} 日`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("zh-CN").format(value);
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message || fallback : fallback;
}

function ResultLoadingView() {
  return (
    <div className="result-page">
      <header className="result-topbar">
        <div className="container">
          <Brand />
        </div>
      </header>
      <main id="main" className="status-page">
        <div className="status-card loading-card">
          <div className="loader-ring" aria-hidden="true" />
          <p>正在整理你的结果…</p>
        </div>
      </main>
    </div>
  );
}

function ResultErrorView({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="result-page">
      <header className="result-topbar">
        <div className="container">
          <Brand />
        </div>
      </header>
      <main id="main" className="status-page">
        <div className="status-card">
          <div className="status-mark">
            <Info size={26} aria-hidden="true" />
          </div>
          <p className="kicker">ONE SMALL PAUSE</p>
          <h1>结果暂时没有加载出来。</h1>
          <p>{message} 你的答案已经保存，可以重试。</p>
          <div className="status-actions">
            <button type="button" className="btn btn-primary" onClick={onRetry}>
              再试一次
            </button>
            <Link href="/" className="quiet-link">
              返回首页
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

function BmiGauge({ value }: { value: number }) {
  const min = 15;
  const max = 35;
  const position = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  return (
    <div className="bmi-gauge" aria-hidden="true">
      <div className="bmi-gauge-track">
        <span className="zone underweight" />
        <span className="zone normal" />
        <span className="zone overweight" />
        <span className="zone obese" />
        <span className="bmi-gauge-marker" style={{ left: `${position}%` }}>
          <i />
        </span>
      </div>
      <div className="bmi-gauge-labels">
        <span>偏轻</span>
        <span>健康</span>
        <span>偏高</span>
        <span>关注</span>
      </div>
    </div>
  );
}

function LockedValueCard({
  icon,
  label,
  title,
  description,
}: {
  icon: React.ReactNode;
  label: string;
  title: string;
  description: string;
}) {
  return (
    <article className="locked-card">
      <div className="locked-card-top">
        <span className="locked-icon">{icon}</span>
        <span className="locked-chip">
          <LockKeyhole size={13} aria-hidden="true" />
          完整计划
        </span>
      </div>
      <p className="locked-label">{label}</p>
      <h3>{title}</h3>
      <p className="locked-description">{description}</p>
    </article>
  );
}

function PaymentModal({
  order,
  paying,
  error,
  onClose,
  onConfirm,
}: {
  order: CheckoutView;
  paying: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !paying) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, paying]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !paying) onClose();
      }}
    >
      <div
        className="pay-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pay-modal-title"
        aria-describedby="pay-modal-description"
        data-testid="pay-modal"
      >
        <button
          ref={closeButtonRef}
          type="button"
          className="modal-close"
          onClick={onClose}
          disabled={paying}
          aria-label="关闭支付弹窗"
        >
          <X size={19} aria-hidden="true" />
        </button>

        <span className="modal-icon">
          <Sparkles size={23} aria-hidden="true" />
        </span>
        <p className="kicker">UNLOCK THE FULL PICTURE</p>
        <h2 id="pay-modal-title">解锁你的完整计划</h2>
        <p id="pay-modal-description" className="modal-lede">
          一次解锁，30 天内随时回来查看你的每日摄入、达成日期和趋势曲线。
        </p>

        <div className="order-box">
          <div className="order-row">
            <span>初衡 · 完整计划</span>
            <strong>30 天</strong>
          </div>
          <div className="order-row order-total">
            <span>应付金额</span>
            <strong>{formatPrice(order.amount.amountCents, order.amount.currency)}</strong>
          </div>
        </div>

        <div className="payment-method">
          <span className="payment-method-icon">
            <CreditCard size={19} aria-hidden="true" />
          </span>
          <div>
            <strong>模拟支付</strong>
            <small>演示环境，不会产生真实扣款</small>
          </div>
          <Check size={17} aria-hidden="true" />
        </div>

        {error ? (
          <div className="form-error" role="alert">
            <Info size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <button
          type="button"
          className="btn btn-primary btn-full btn-large"
          onClick={onConfirm}
          disabled={paying}
          data-testid="confirm-pay"
        >
          {paying ? (
            <LoaderCircle className="spin" size={19} aria-hidden="true" />
          ) : (
            <LockKeyhole size={18} aria-hidden="true" />
          )}
          {paying
            ? "正在确认支付…"
            : `确认模拟支付 ${formatPrice(order.amount.amountCents, order.amount.currency)}`}
        </button>
        <button
          type="button"
          className="modal-later"
          onClick={onClose}
          disabled={paying}
        >
          暂不解锁
        </button>
        <p className="modal-fine-print">
          <ShieldCheck size={14} aria-hidden="true" />
          不收集银行卡信息 · 不自动续费 · 30 天有效
        </p>
      </div>
    </div>
  );
}

function ResultTopbar({ premium }: { premium: boolean }) {
  return (
    <header className="result-topbar">
      <div className="container result-topbar-inner">
        <Brand />
        <div className="result-topbar-meta">
          <span className={premium ? "result-status premium" : "result-status"}>
            <i aria-hidden="true" />
            {premium ? "完整计划已解锁" : "初步分析"}
          </span>
          <Link href="/" className="quiet-link result-home-link">
            首页
          </Link>
        </div>
      </div>
    </header>
  );
}

function PreviewContent({
  view,
  actionError,
  checkingOut,
  onUnlock,
}: {
  view: PreviewResultView;
  actionError: string | null;
  checkingOut: boolean;
  onUnlock: () => void;
}) {
  const hasRange = view.summary.dailyCalorieRangeKcal !== null;
  const canSell = hasRange;
  return (
    <div data-testid="preview-result">
      <section className="result-intro">
        <p className="kicker">YOUR STARTING POINT</p>
        <h1>
          你的起点，
          <span className="accent-line">已经清楚了。</span>
        </h1>
        <p className="result-lede">
          这是免费分析。完整计划里，还有你的每日摄入、预计达成日期，以及一条属于你的 12 周趋势。
        </p>
      </section>

      <section className="preview-grid" aria-label="免费分析结果">
        <article className="result-card bmi-card">
          <div className="card-eyebrow">
            <span className="card-icon">
              <Scale size={18} aria-hidden="true" />
            </span>
            你的 BMI
          </div>
          <div className="bmi-number-row">
            <strong data-testid="bmi-value">{view.summary.bmi.toFixed(2)}</strong>
            <span className={`bmi-category ${view.summary.bmiCategory}`}>
              {BMI_LABELS[view.summary.bmiCategory]}
            </span>
          </div>
          <BmiGauge value={view.summary.bmi} />
          <p className="card-note">{BMI_COPY[view.summary.bmiCategory]}</p>
        </article>

        <article className="result-card range-card">
          <div className="card-eyebrow">
            <span className="card-icon">
              <Flame size={18} aria-hidden="true" />
            </span>
            每日热量参考区间
          </div>
          {view.summary.dailyCalorieRangeKcal ? (
            <>
              <div className="range-number-row">
                <strong>
                  {view.summary.dailyCalorieRangeKcal.min.toLocaleString("zh-CN")}
                  <i>–</i>
                  {view.summary.dailyCalorieRangeKcal.max.toLocaleString("zh-CN")}
                </strong>
                <span>kcal / 天</span>
              </div>
              <div className="range-scale" aria-hidden="true">
                <span />
              </div>
              <p className="card-note">
                这是一个参考区间。完整的计划会把区间收窄成一个明确的每日目标。
              </p>
            </>
          ) : (
            <div className="safety-only">
              <strong>先不急着定热量。</strong>
              <p>当前输入触发了安全边界，我们建议先由专业人士评估，而不是硬算一个数字。</p>
            </div>
          )}
        </article>
      </section>

      {canSell ? (
        <>
          <section className="locked-section" aria-label="完整计划包含">
            <div className="locked-heading">
              <div>
                <p className="kicker">THE FULL PICTURE</p>
                <h2>
                  还有两件事，
                  <br />
                  决定你能不能坚持下去。
                </h2>
              </div>
              <p>
                不是更多数字，而是把它们放回一条时间线上。知道往哪走，也知道要走多久。
              </p>
            </div>
            <div className="locked-grid">
              <div className="locked-card-wrap">
                <LockedValueCard
                  icon={<CalendarDays size={21} aria-hidden="true" />}
                  label="预计达成日期"
                  title="什么时候，能看到变化？"
                  description="把你的目标体重、安全热量缺口和当前代谢放在一起，估算一个可参考的日期。"
                />
                <div className="locked-visual locked-date-visual" aria-hidden="true">
                  <span className="blur-date">20•• · •• · ••</span>
                  <div className="locked-bar">
                    <i />
                  </div>
                  <div className="locked-bar short">
                    <i />
                  </div>
                </div>
              </div>
              <div className="locked-card-wrap locked-chart-card">
                <LockedValueCard
                  icon={<ChartSpline size={21} aria-hidden="true" />}
                  label="12 周体重趋势"
                  title="变化会是什么形状？"
                  description="不只是一条终点线。你会看到从现在开始，每周可能的体重与 BMI 变化。"
                />
                <div className="locked-chart-skeleton" aria-hidden="true">
                  <svg viewBox="0 0 460 140" preserveAspectRatio="none">
                    <path
                      d="M8 106 C70 94 100 96 146 80 S224 68 274 56 S356 40 450 26"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeDasharray="4 8"
                    />
                    <path
                      d="M8 106 C70 94 100 96 146 80 S224 68 274 56 S356 40 450 26 L450 140 L8 140 Z"
                      fill="url(#locked-wave)"
                    />
                    <defs>
                      <linearGradient id="locked-wave" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="currentColor" stopOpacity=".16" />
                        <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <span className="locked-chart-badge">
                    <LockKeyhole size={13} aria-hidden="true" />
                    解锁后查看你的曲线
                  </span>
                </div>
              </div>
            </div>
          </section>

          {view.paywall ? (
            <section className="paywall-card" data-testid="paywall">
              <div className="paywall-copy">
                <p className="kicker kicker-light">MAKE IT ACTIONABLE</p>
                <h2>
                  把「知道」，
                  <br />
                  变成「做到」。
                </h2>
                <p>
                  完整计划不会替你生活，但它会告诉你：每天大概吃多少、按什么节奏走、什么时候可能到达。
                </p>
                <ul className="paywall-benefits">
                  {view.paywall.benefits.map((benefit) => (
                    <li key={benefit}>
                      <Check size={17} aria-hidden="true" />
                      {benefit}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="paywall-buy">
                <div className="paywall-price-row">
                  <span>完整计划</span>
                  <div>
                    <strong>{formatPrice(view.paywall.price.amountCents, view.paywall.price.currency)}</strong>
                    <small>一次解锁 · 30 天</small>
                  </div>
                </div>
                {actionError ? (
                  <div className="form-error form-error-light" role="alert">
                    <Info size={16} aria-hidden="true" />
                    <span>{actionError}</span>
                  </div>
                ) : null}
                <button
                  type="button"
                  className="btn btn-light btn-large btn-full"
                  onClick={onUnlock}
                  disabled={checkingOut}
                  data-testid="unlock-button"
                >
                  {checkingOut ? (
                    <LoaderCircle className="spin" size={19} aria-hidden="true" />
                  ) : (
                    <LockKeyhole size={18} aria-hidden="true" />
                  )}
                  {checkingOut ? "正在准备订单…" : "解锁完整计划"}
                </button>
                <p className="paywall-fine-print">
                  <ShieldCheck size={14} aria-hidden="true" />
                  模拟支付，不会真实扣款 · 不自动续费
                </p>
                <div className="paywall-trust">
                  <span>支付后立即解锁</span>
                  <span>刷新仍可查看</span>
                </div>
              </div>
            </section>
          ) : null}
        </>
      ) : (
        <section className="safety-card" data-testid="safety-only">
          <span className="safety-icon">
            <Info size={23} aria-hidden="true" />
          </span>
          <div>
            <p className="kicker">A SAFETY CHECK</p>
            <h2>这一次，我们不建议你购买计划。</h2>
            <p>
              你的输入触发了一项安全边界：当前数据不足以生成一份可靠的每日摄入与达成日期。
              请先咨询医生或注册营养师，再制定适合自己的方案。
            </p>
          </div>
        </section>
      )}

      <div className="result-footnote">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>你的答案和结果已保存在当前会话中。结果基于公式估算，不构成医疗建议。</span>
      </div>
    </div>
  );
}

function PremiumContent({ view }: { view: PremiumResultView }) {
  const { details, summary } = view;
  const hasPlan = details.dailyCalorieTargetKcal !== null;
  const isMaintain = details.targetDate === null && details.estimatedWeeks === 0;
  const flags = details.planFlags;

  return (
    <div data-testid="premium-result">
      <section className="result-intro premium-intro">
        <p className="kicker">YOUR COMPLETE PLAN</p>
        <h1>
          你的计划，
          <span className="accent-line">已经准备好了。</span>
        </h1>
        <p className="result-lede">
          这不是一张更严格的清单。它是一份按你的基础代谢、活动量和目标计算出来的节奏参考。先从今天的一餐开始。
        </p>
      </section>

      <section className={`premium-hero ${hasPlan ? "" : "premium-hero-safety"}`}>
        <div className="premium-hero-main">
          <p className="hero-label">
            {isMaintain ? "你的目标" : hasPlan ? "预计达成日" : "需要先评估"}
          </p>
          {hasPlan ? (
            <>
              <h2 className="target-date" data-testid="target-date">
                {details.targetDate
                  ? formatDateDot(details.targetDate)
                  : "维持当前体重"}
              </h2>
              <p className="hero-meta">
                {details.targetDate ? (
                  <>
                    约 {details.estimatedWeeks} 周 · 每周约{" "}
                    {details.weeklyRateKg?.toFixed(2)} kg · 目标{" "}
                    {details.targetWeightKg.toFixed(1)} kg
                  </>
                ) : (
                  <>保持 {details.targetWeightKg.toFixed(1)} kg，把已经建立起来的节奏稳住。</>
                )}
              </p>
            </>
          ) : (
            <>
              <h2 className="target-date">先咨询专业人士</h2>
              <p className="hero-meta">
                当前估算代谢低于安全建议范围，我们没有为你生成热量目标和达成日期。
              </p>
            </>
          )}
        </div>
        <div className="premium-hero-calorie">
          <span>每日摄入目标</span>
          <strong>
            {details.dailyCalorieTargetKcal
              ? formatNumber(details.dailyCalorieTargetKcal)
              : "—"}
            <small>kcal / 天</small>
          </strong>
          <div className="hero-calorie-note">
            <Flame size={15} aria-hidden="true" />
            {details.dailyCalorieTargetKcal
              ? "按当前活动量估算"
              : "暂不提供热量建议"}
          </div>
        </div>
        <div className="premium-hero-orbit" aria-hidden="true" />
      </section>

      <section className="premium-stats" aria-label="计划关键数据">
        <article className="stat-card">
          <span className="stat-icon">
            <Activity size={19} aria-hidden="true" />
          </span>
          <p>基础代谢 BMR</p>
          <strong>{formatNumber(details.bmrKcal)}</strong>
          <small>kcal / 天</small>
        </article>
        <article className="stat-card">
          <span className="stat-icon">
            <HeartPulse size={19} aria-hidden="true" />
          </span>
          <p>每日消耗 TDEE</p>
          <strong>{formatNumber(details.tdeeKcal)}</strong>
          <small>kcal / 天</small>
        </article>
        <article className="stat-card">
          <span className="stat-icon">
            <TrendingDown size={19} aria-hidden="true" />
          </span>
          <p>每周变化</p>
          <strong>{details.weeklyRateKg !== null ? details.weeklyRateKg.toFixed(2) : "—"}</strong>
          <small>kg / 周</small>
        </article>
        <article className="stat-card">
          <span className="stat-icon">
            <Scale size={19} aria-hidden="true" />
          </span>
          <p>你的 BMI</p>
          <strong>{summary.bmi.toFixed(2)}</strong>
          <small>{BMI_LABELS[summary.bmiCategory]}</small>
        </article>
      </section>

      {flags.length > 0 ? (
        <section className="flag-notice" aria-label="计划安全提示">
          <span className="flag-notice-icon">
            <ShieldCheck size={20} aria-hidden="true" />
          </span>
          <div>
            <strong>计划安全提示</strong>
            <ul>
              {flags.map((flag) => (
                <li key={flag}>{FLAG_COPY[flag]}</li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {hasPlan ? (
        <section className="chart-card">
          <div className="chart-card-head">
            <div>
              <p className="kicker">THE NEXT 12 WEEKS</p>
              <h2>未来 12 周体重趋势</h2>
            </div>
            <span className="chart-legend">
              <i aria-hidden="true" />
              按当前节奏估算
            </span>
          </div>
          <TrendChart points={details.projection} />
          <p className="chart-footnote">
            曲线按当前每日热量差和活动量线性估算，真实变化会受到代谢适应、作息与执行情况影响。
          </p>
        </section>
      ) : null}

      <section className="plan-explain">
        <div className="plan-explain-heading">
          <p className="kicker">HOW IT WORKS</p>
          <h2>这份节奏，是怎么来的？</h2>
        </div>
        <div className="explain-grid">
          <article>
            <span>01</span>
            <h3>你的基础消耗</h3>
            <p>
              基础代谢约 {formatNumber(details.bmrKcal)} kcal，结合你每周的运动量，估算每日总消耗约{" "}
              {formatNumber(details.tdeeKcal)} kcal。
            </p>
          </article>
          <article>
            <span>02</span>
            <h3>温和的热量差</h3>
            <p>
              {details.dailyCalorieTargetKcal
                ? `每日摄入目标约 ${formatNumber(details.dailyCalorieTargetKcal)} kcal。`
                : "当前数据没有生成安全的热量目标。"}
              我们把安全下限放在速度之前，不用极端缺口换一个更早的日期。
            </p>
          </article>
          <article>
            <span>03</span>
            <h3>预计达成节奏</h3>
            <p>
              {details.targetDate
                ? `按当前节奏，约 ${details.estimatedWeeks} 周后接近目标，日期为 ${formatDateChinese(details.targetDate)}。`
                : isMaintain
                  ? "你的目标是维持，因此不设定达成日期。"
                  : "因此没有生成预计达成日期。"}
            </p>
          </article>
        </div>
      </section>

      <div className="premium-footer-note">
        <div>
          <p>
            <Leaf size={16} aria-hidden="true" />
            慢慢来，比较快。
          </p>
          <span>
            估算结果不构成医疗建议或效果保证。如处于孕期、哺乳期、青少年阶段或有基础疾病，请先咨询专业人士。
          </span>
        </div>
        <div className="premium-meta">
          <span>算法版本 {details.algorithmVersion}</span>
          <span>生成于 {new Date(view.computedAt).toLocaleDateString("zh-CN")}</span>
        </div>
      </div>
    </div>
  );
}

export function ResultExperience() {
  const router = useRouter();
  const [result, setResult] = useState<ResultView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const [order, setOrder] = useState<CheckoutView | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [justPaid, setJustPaid] = useState(false);

  const loadResult = useCallback(async () => {
    try {
      const fresh = await getResult();
      setResult(fresh);
    } catch (error) {
      if (
        error instanceof ApiError &&
        [401, 404, 409].includes(error.status)
      ) {
        router.replace("/quiz");
        return;
      }
      setLoadError(errorText(error, "暂时无法加载结果，请稍后重试。"));
    }
  }, [router]);

  useEffect(() => {
    // Client-only result hydration after an awaited request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadResult();
  }, [loadResult]);

  useEffect(() => {
    if (!justPaid) return;
    const timer = window.setTimeout(() => setJustPaid(false), 4200);
    return () => window.clearTimeout(timer);
  }, [justPaid]);

  const closeModal = useCallback(() => {
    if (paying) return;
    setModalOpen(false);
    setPayError(null);
  }, [paying]);

  const beginCheckout = async () => {
    if (!result || result.tier !== "preview" || checkingOut) return;
    setCheckingOut(true);
    setActionError(null);
    try {
      const nextOrder = await createCheckout(result.paywall.planCode);
      setOrder(nextOrder);
      setPayError(null);
      setModalOpen(true);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          router.replace("/quiz");
          return;
        }
        if (error.code === "ALREADY_SUBSCRIBED") {
          await loadResult();
          return;
        }
      }
      setActionError(errorText(error, "暂时无法创建订单，请稍后重试。"));
    } finally {
      setCheckingOut(false);
    }
  };

  const confirmPay = async () => {
    if (!order || paying) return;
    setPaying(true);
    setPayError(null);
    let paymentConfirmed = false;
    try {
      const paid = await payApi(order.paymentId);
      paymentConfirmed = paid.paymentStatus === "succeeded";
      if (paid.subscription.status !== "active") {
        setPayError("支付状态已确认，但订阅尚未生效。请稍后再试。");
        return;
      }
      const fresh = await getResult();
      if (fresh.tier !== "premium") {
        setResult(fresh);
        setPayError("支付已成功，但结果尚未解锁。请再点击一次确认。");
        return;
      }
      setResult(fresh);
      setModalOpen(false);
      setOrder(null);
      setActionError(null);
      setJustPaid(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace("/quiz");
        return;
      }
      setPayError(
        paymentConfirmed
          ? "支付已成功，但刷新结果失败。请再点击一次确认按钮，不会重复扣款。"
          : errorText(error, "支付确认失败，请稍后重试。"),
      );
    } finally {
      setPaying(false);
    }
  };

  const isPremium = result?.tier === "premium";

  if (loadError && !result) {
    return (
      <ResultErrorView
        message={loadError}
        onRetry={() => {
          setLoadError(null);
          void loadResult();
        }}
      />
    );
  }
  if (!result) {
    return <ResultLoadingView />;
  }

  return (
    <div className="result-page">
      <ResultTopbar premium={isPremium} />
      <main id="main" className="container result-main">
        {result.tier === "preview" ? (
          <PreviewContent
            view={result}
            actionError={actionError}
            checkingOut={checkingOut}
            onUnlock={() => void beginCheckout()}
          />
        ) : (
          <PremiumContent view={result} />
        )}

        <div className="result-bottom-nav">
          <Link href="/" className="quiet-link">
            <ArrowLeft size={16} aria-hidden="true" />
            返回首页
          </Link>
          {isPremium ? (
            <span className="result-bottom-chip">
              <CircleCheck size={16} aria-hidden="true" />
              完整计划已解锁
            </span>
          ) : (
            <span className="result-bottom-chip">
              <Clock3 size={16} aria-hidden="true" />
              答案已保存
            </span>
          )}
        </div>
      </main>

      <footer className="result-footer">
        <div className="container result-footer-inner">
          <span>
            <ShieldCheck size={15} aria-hidden="true" />
            你的健康数据只用于本次评估
          </span>
          <span>初衡 CHUHENG · 结果基于公式估算，不构成医疗建议</span>
        </div>
      </footer>

      {modalOpen && order ? (
        <PaymentModal
          order={order}
          paying={paying}
          error={payError}
          onClose={closeModal}
          onConfirm={() => void confirmPay()}
        />
      ) : null}

      {justPaid ? (
        <div className="unlock-toast" role="status" aria-live="polite">
          <span>
            <PartyPopper size={19} aria-hidden="true" />
          </span>
          <div>
            <strong>完整计划已解锁</strong>
            <small>你的每日摄入、达成日期和曲线已经准备好了。</small>
          </div>
          <Check size={18} aria-hidden="true" />
        </div>
      ) : null}
    </div>
  );
}
