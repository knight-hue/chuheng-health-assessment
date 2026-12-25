import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock3,
  HeartPulse,
  Leaf,
  LockKeyhole,
  Scale,
  ShieldCheck,
  Sparkles,
  TrendingDown,
} from "lucide-react";

import { Brand } from "@/components/Brand";

const principles = [
  {
    number: "01",
    icon: Scale,
    title: "先算清楚，再开始",
    copy: "用 Mifflin-St Jeor 公式估算基础代谢，再结合每周运动天数得到每日消耗。不是拍脑袋定一个「少吃点」。",
  },
  {
    number: "02",
    icon: Leaf,
    title: "不卖焦虑，只给节奏",
    copy: "给你区间、速度和预计日期，不承诺「七天蜕变」，也不用假倒计时催你下单。",
  },
  {
    number: "03",
    icon: ShieldCheck,
    title: "把安全边界写在明处",
    copy: "年龄、目标体重和 BMI 都有明确边界。目标不合理时，宁可不给数字，也不硬算一个危险答案。",
  },
];

const faqs = [
  {
    question: "不付费能看到什么？",
    answer:
      "提交测评后，你可以免费看到 BMI、体型区间、每日热量参考区间，以及是否存在需要专业评估的安全提示。只有完整计划里的精确数值和趋势曲线需要解锁。",
  },
  {
    question: "为什么需要性别、年龄和身体数据？",
    answer:
      "基础代谢估算公式会用到这些数据。我们只把它们用于本次测评和计划计算，不要求注册，也不收集姓名或邮箱。",
  },
  {
    question: "我的目标体重不合理会怎样？",
    answer:
      "服务端会检查目标方向与目标 BMI。比如减重目标低于健康 BMI 范围，或目标与所选方向矛盾，会直接返回明确提示，而不会生成一份看似漂亮但不可执行的计划。",
  },
  {
    question: "¥39 是真的扣款吗？",
    answer:
      "这是一次模拟支付：不会出现真实支付页面，不会扣款，也不会自动续费。解锁后，完整计划在当前会话中有效 30 天。",
  },
  {
    question: "结果准确吗？",
    answer:
      "结果基于公开的代谢估算公式和能量换算，是一个用于自我了解的估算，不是医疗诊断或效果保证。如处于特殊生理阶段或存在健康问题，请先咨询专业人士。",
  },
];

export default function HomePage() {
  return (
    <div className="landing">
      <div className="ambient ambient-one" aria-hidden="true" />
      <div className="ambient ambient-two" aria-hidden="true" />

      <header className="site-header">
        <div className="container header-inner">
          <Brand />
          <nav className="nav-links" aria-label="主导航">
            <a href="#why">为什么是初衡</a>
            <a href="#what-you-get">你会得到什么</a>
            <a href="#method">计算方法</a>
            <a href="#faq">常见问题</a>
          </nav>
          <Link href="/quiz" className="btn btn-ghost btn-small">
            开始测评
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main id="main">
        <section className="hero container">
          <div className="hero-copy">
            <div className="eyebrow">
              <Sparkles size={14} aria-hidden="true" />
              基于代谢数据的个性化计划
            </div>
            <h1>
              别再猜该吃多少。
              <span className="accent-line">先读懂你的身体。</span>
            </h1>
            <p className="hero-lede">
              用 3 分钟回答 7 个问题。初衡会基于你的基础代谢与活动量，给出每日摄入参考、预计达成日期，以及一条看得见的 12 周趋势。
            </p>
            <div className="hero-actions">
              <Link href="/quiz" className="btn btn-primary btn-large" data-testid="start-cta">
                免费生成我的计划
                <ArrowRight size={19} aria-hidden="true" />
              </Link>
              <a className="quiet-link" href="#what-you-get">
                先看看能得到什么
                <span aria-hidden="true">↘</span>
              </a>
            </div>
            <ul className="hero-facts" aria-label="测评说明">
              <li>
                <Clock3 size={16} aria-hidden="true" />
                约 2 分钟
              </li>
              <li>
                <ShieldCheck size={16} aria-hidden="true" />
                无需注册，不填邮箱
              </li>
              <li>
                <HeartPulse size={16} aria-hidden="true" />
                数据只用于本次评估
              </li>
            </ul>
          </div>

          <div className="hero-visual" aria-label="产品示例预览">
            <div className="photo-orbit" aria-hidden="true" />
            <div className="hero-photo-frame">
              <Image
                src="/images/hero-meditation.webp"
                alt="晨光中静坐的人，代表重新与身体建立连接"
                fill
                priority
                sizes="(max-width: 900px) 92vw, 520px"
                className="hero-photo"
              />
              <div className="hero-photo-wash" aria-hidden="true" />
              <p className="hero-photo-caption">
                慢一点，
                <br />
                听身体说完。
              </p>
            </div>

            <div className="float-card float-bmi">
              <span className="float-tag">示例预览</span>
              <p className="float-label">你的 BMI</p>
              <div className="float-metric">
                <strong>23.9</strong>
                <span>正常区间</span>
              </div>
              <div className="bmi-bar" aria-hidden="true">
                <span />
                <i />
              </div>
              <div className="bmi-labels" aria-hidden="true">
                <span>偏轻</span>
                <span>正常</span>
                <span>偏高</span>
              </div>
            </div>

            <div className="float-card float-plan">
              <div className="float-plan-head">
                <span>你的每日节奏</span>
                <span className="float-tag">示例</span>
              </div>
              <div className="float-calories">
                <strong>1,700</strong>
                <span>kcal / 天</span>
              </div>
              <div className="spark-bars" aria-hidden="true">
                {[40, 55, 48, 68, 62, 76, 70].map((height, index) => (
                  <i key={index} style={{ height: `${height}%` }} />
                ))}
              </div>
              <div className="float-plan-foot">
                <TrendingDown size={15} aria-hidden="true" />
                预计 19 周达成
              </div>
            </div>
          </div>
        </section>

        <section className="trust-strip" aria-label="产品承诺">
          <div className="container trust-inner">
            <span>
              <Check size={16} aria-hidden="true" />
              基于可解释的代谢公式
            </span>
            <span>
              <Check size={16} aria-hidden="true" />
              先看免费结果，再决定是否解锁
            </span>
            <span>
              <Check size={16} aria-hidden="true" />
              不填邮箱，匿名使用
            </span>
            <span>
              <Check size={16} aria-hidden="true" />
              模拟支付，不产生真实扣款
            </span>
          </div>
        </section>

        <section id="why" className="section container">
          <div className="section-heading split-heading">
            <div>
              <p className="kicker">WHY CHUHENG</p>
              <h2>
                不是又一个
                <br />
                「少吃多动」计算器。
              </h2>
            </div>
            <p className="section-intro">
              大多数计划从「应该」出发。初衡从你的基础代谢、活动量和目标出发，把数字变成一条可以执行的路线。
            </p>
          </div>
          <div className="principle-grid">
            {principles.map((principle) => {
              const Icon = principle.icon;
              return (
                <article key={principle.number} className="principle-card">
                  <div className="principle-top">
                    <span className="principle-icon">
                      <Icon size={22} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <span className="principle-number">{principle.number}</span>
                  </div>
                  <h3>{principle.title}</h3>
                  <p>{principle.copy}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section id="what-you-get" className="section container">
          <div className="section-heading centered">
            <p className="kicker">WHAT YOU GET</p>
            <h2>
              免费的已经有用，
              <br />
              完整的让你能行动。
            </h2>
            <p>
              先用免费结果认识自己的起点。如果它让你想继续，再用一顿外卖的价格，把区间变成具体计划。
            </p>
          </div>

          <div className="plan-compare">
            <article className="plan-card plan-card-free">
              <div className="plan-card-head">
                <div>
                  <p className="plan-name">免费结果</p>
                  <p className="plan-subtitle">提交后立即看到</p>
                </div>
                <p className="plan-price">
                  <span>¥</span>0
                </p>
              </div>
              <ul className="check-list">
                <li>
                  <Check size={17} aria-hidden="true" />
                  你的 BMI 与所处的体型区间
                </li>
                <li>
                  <Check size={17} aria-hidden="true" />
                  每日热量参考区间
                </li>
                <li>
                  <Check size={17} aria-hidden="true" />
                  是否存在需要专业评估的安全提示
                </li>
              </ul>
              <Link href="/quiz" className="btn btn-ghost plan-cta">
                先做测评，免费看结果
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <p className="fine-print">不需要任何支付信息。</p>
            </article>

            <article className="plan-card plan-card-premium">
              <div className="plan-card-glow" aria-hidden="true" />
              <div className="plan-card-head">
                <div>
                  <p className="plan-name">
                    完整计划
                    <span className="plan-badge">
                      <Sparkles size={12} aria-hidden="true" />
                      推荐
                    </span>
                  </p>
                  <p className="plan-subtitle">30 天完整访问</p>
                </div>
                <p className="plan-price">
                  <span>¥</span>39
                </p>
              </div>
              <ul className="check-list">
                <li>
                  <Check size={17} aria-hidden="true" />
                  精准每日摄入目标
                </li>
                <li>
                  <Check size={17} aria-hidden="true" />
                  基础代谢 BMR 与每日消耗 TDEE
                </li>
                <li>
                  <Check size={17} aria-hidden="true" />
                  预计达成日期与每周变化速度
                </li>
                <li>
                  <Check size={17} aria-hidden="true" />
                  未来 12 周体重趋势曲线
                </li>
                <li>
                  <Check size={17} aria-hidden="true" />
                  安全提示与算法版本，结果可追溯
                </li>
              </ul>
              <Link href="/quiz" className="btn btn-light plan-cta">
                测完解锁完整计划
                <LockKeyhole size={17} aria-hidden="true" />
              </Link>
              <p className="fine-print fine-print-light">
                模拟支付，不产生真实扣款；不自动续费。
              </p>
            </article>
          </div>
        </section>

        <section id="method" className="section container">
          <div className="method-panel">
            <div className="method-copy">
              <p className="kicker kicker-light">THE METHOD</p>
              <h2>
                一份可信的计划，
                <br />
                从把算法说清楚开始。
              </h2>
              <p className="method-lede">
                我们用 Mifflin-St Jeor 公式估算基础代谢，再乘以与你每周运动天数对应的活动系数，得到每日消耗。
                然后根据你的目标设置温和的热量差，并将安全下限放在首位。
              </p>
              <div className="formula-card" aria-label="基础代谢公式">
                <span>Mifflin-St Jeor</span>
                <code>
                  BMR = 10 × 体重 + 6.25 × 身高 − 5 × 年龄 + 性别系数
                </code>
              </div>
              <ul className="method-facts">
                <li>能量换算：7700 kcal ≈ 1 kg</li>
                <li>每日摄入建议不低于性别安全下限，也不低于基础代谢</li>
                <li>结果只是估算，不构成医疗诊断或效果保证</li>
              </ul>
            </div>
            <div className="method-visual">
              <div className="method-photo-wrap">
                <Image
                  src="/images/hero-food.webp"
                  alt="色彩丰富的一餐，代表可持续的饮食方式"
                  fill
                  sizes="(max-width: 900px) 92vw, 420px"
                  className="method-photo"
                />
              </div>
              <div className="method-quote">
                <Leaf size={19} aria-hidden="true" />
                <p>
                  你不需要一份完美的菜单，
                  <br />
                  只需要一个能坚持下去的节奏。
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="faq" className="section container faq-section">
          <div className="section-heading centered">
            <p className="kicker">BEFORE YOU START</p>
            <h2>你可能想知道</h2>
          </div>
          <div className="faq-list">
            {faqs.map((faq) => (
              <details key={faq.question} className="faq-item">
                <summary>
                  <span>{faq.question}</span>
                  <i aria-hidden="true">+</i>
                </summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="final-cta-wrap container">
          <div className="final-cta">
            <div className="final-cta-ring" aria-hidden="true" />
            <p className="kicker">START WITH CURIOSITY</p>
            <h2>
              你的身体，
              <br />
              比数字更值得理解。
            </h2>
            <p>
              7 个问题，约 2 分钟。先看清起点，再决定下一步。
            </p>
            <Link href="/quiz" className="btn btn-primary btn-large">
              开始免费测评
              <ArrowRight size={19} aria-hidden="true" />
            </Link>
            <small>无需注册 · 数据仅用于本次评估 · 模拟支付</small>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div>
            <Brand />
            <p className="footer-note">
              初衡是一个用于健康测评演示的产品。结果基于公式估算，不构成医疗建议。
            </p>
          </div>
          <div className="footer-links">
            <a href="#why">为什么是初衡</a>
            <a href="#method">计算方法</a>
            <a href="#faq">常见问题</a>
            <Link href="/quiz">开始测评</Link>
          </div>
          <p className="footer-meta">
            © 2026 CHUHENG · 摄影素材来自 Unsplash
          </p>
        </div>
      </footer>
    </div>
  );
}
