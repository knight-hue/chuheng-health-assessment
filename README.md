# 初衡 CHUHENG · 健康测评与订阅解锁

[![CI](https://github.com/knight-hue/chuheng-health-assessment/actions/workflows/ci.yml/badge.svg)](https://github.com/knight-hue/chuheng-health-assessment/actions/workflows/ci.yml)

> 一个从数据库到权限、支付、测试都站得住的健康测评全栈实现：匿名会话 → 7 步增量保存 → 中断恢复 → 服务端评估与结果快照 → 免费预览 → 模拟支付 → 完整计划。

**本地验证（本机实际运行）**

- 单元 + 集成测试：**93 / 93 通过**（11 个文件、真实 PostgreSQL）
- Playwright E2E：**2 / 2 通过**（完整漏斗 + 付费前后对比）
- Newman 重放 Postman collection：**16 requests / 20 assertions 全部通过**
- 覆盖率（核心域 + 服务层）：**91.66% statements / 84.81% branches / 94.59% functions / 94.54% lines**
- `next build` 生产构建通过；CI 等价命令在本地执行通过
- GitHub Actions workflow 已配置：[`.github/workflows/ci.yml`](.github/workflows/ci.yml)

**线上地址（公网可达，已在线验收）**：<https://chuheng-health-assessment.netlify.app>

- 代码仓库：<https://github.com/knight-hue/chuheng-health-assessment>
- 部署：Netlify（Next.js Runtime，Production 可见性 Public）→ Neon PostgreSQL（AWS us-east-1）
- CI：[GitHub Actions 运行记录](https://github.com/knight-hue/chuheng-health-assessment/actions/runs/51911642758)，`quality` 与 `e2e` 两个 job 均通过
- 在线实跑：`node scripts/demo-api-flow.mjs https://chuheng-health-assessment.netlify.app` 全流程通过（建会话 → 7 步 → 提交 → 预览 → checkout → `/pay` → premium）；两个公开演示会话在线上分别返回 `tier=preview` 与 `tier=premium`
- Vercel 部署同样已成功（<https://chuheng-health-assessment.vercel.app>），但 `*.vercel.app` 在中国大陆被 DNS 污染、不可达，对外地址以 Netlify 为准

部署步骤、环境变量见下文[部署](#部署当前线上netlify--neon备选vercel--supabase)一节；本地演示说明放在[演示入口](#演示入口)。

---

## 产品是什么

BetterMe 这类产品表面是问卷，真正的基础设施是：

1. 用户每回答一个问题都要落库，关掉页面回来还能继续；
2. 评估必须由服务端计算，结果可追溯；
3. 免费结果必须有价值，但不能泄漏付费内容；
4. 付费后同一会话立即解锁，重复支付不重复生效；
5. 以上每一条都能被自动化测试证明。

「初衡」按这个顺序搭建，而不是先做一张漂亮表单再补后端。

### 一次完整流程

```text
落地页
  ↓ 点击「免费生成我的计划」
匿名会话（Cookie）
  ↓ 7 步：性别 → 目标 → 年龄 → 身高 → 体重 → 目标体重 → 运动频率
每一步 PUT 保存，刷新/关页后恢复
  ↓ 提交
服务端计算 BMI / 建议摄入 / 目标日期 / 12 周趋势
  ↓ 持久化结果快照
免费结果：BMI、体型区间、每日热量区间
  ↓ checkout → /pay（模拟支付）
同一 Cookie 立即得到完整结果
```

### 交付清单

- 匿名会话与 90 天 HttpOnly Cookie
- 7 步分步保存、进度恢复、乐观锁 `expectedVersion`、依赖清理、幂等重试
- 服务端健康评估算法与不可变结果快照
- 非会员/会员两套响应类型，非会员拿不到受保护字段
- 模拟订阅：checkout、`/pay`、30 天周期、幂等支付、并发只激活一次
- 真实 PostgreSQL 上的 93 个自动化测试 + 2 个 Playwright E2E
- GitHub Actions CI、Docker 一键测试库、覆盖率门槛
- Postman collection、cURL 可重放流程、公开演示会话
- Prisma schema、Mermaid schema 图、AI 使用复盘

## 演示入口

### 本地

```bash
pnpm install
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
pnpm db:up                  # 启动 Docker PostgreSQL 16
pnpm db:deploy              # 应用已提交的 migration
pnpm db:seed                # 创建公开演示会话（可选）
pnpm dev                    # http://localhost:3000
```

### 公开演示会话

`pnpm db:seed` 会创建两条**合成**演示数据（无真实用户信息）。它们是公开凭据，仅用于评审，不要用于真实部署。

```text
未支付（预览）：ch_session=unpaid_KVJ_LZ2fKHGZgIEOUtdKy-NHqypZ-OJAN2qjj7ZBKbE
已支付（完整）：ch_session=paid_qwU119z3FvWAdMBHjsWg7bvgA6vKWAW_1V-V2hoUA2U
```

两个会话的答案、结果数值相同，只有订阅状态不同。`paid` 演示会话在 seed 时被设为 365 天有效，确保评审期间不过期；真实用户在 UI 中购买的是 30 天。

直接对比（替换 `BASE`）：

```bash
BASE=http://localhost:3000

# 未支付：tier=preview，没有 details / targetDate / projection
curl -s -H "Cookie: ch_session=unpaid_KVJ_LZ2fKHGZgIEOUtdKy-NHqypZ-OJAN2qjj7ZBKbE" \
  "$BASE/api/v1/assessments/current/result"

# 已支付：tier=premium，包含 details
curl -s -H "Cookie: ch_session=paid_qwU119z3FvWAdMBHjsWg7bvgA6vKWAW_1V-V2hoUA2U" \
  "$BASE/api/v1/assessments/current/result"
```

### `/pay` 可重放方式

`/pay` 需要先有当前用户的 pending 订单，不能凭空用金额或 userId 激活会员。三种重放方式：

1. **Postman**：导入 [`docs/postman_collection.json`](docs/postman_collection.json)。集合先用显式 Cookie 验证两个演示会话，再在 `Fresh session funnel` 文件夹里从创建会话执行到 `/pay`；checkout 的测试脚本会自动把 `paymentId` 写入变量。已用 Newman 完整重放通过（16 requests / 20 assertions）。
2. **Node 脚本**（跨平台）：

   ```bash
   node scripts/demo-api-flow.mjs http://localhost:3000
   ```

   脚本会新建会话、完成七步、提交、确认预览没有受保护字段、checkout、`/pay`、确认结果变成 premium；重复调用不会重复计费。
3. **cURL**：完整逐步请求、错误码和字段定义见 [`docs/API.md`](docs/API.md)。关键两段是：

   ```bash
   curl -s -c jar.txt -X POST "$BASE/api/v1/sessions"
   # 省略：7 次 PUT steps/{step} + POST submit
   curl -s -b jar.txt -X POST "$BASE/api/v1/subscriptions/checkout" \
     -H "Content-Type: application/json" -d '{"planCode":"premium_30d"}'
   PAYMENT_ID=<上一步返回的 paymentId>
   curl -s -b jar.txt -X POST "$BASE/api/v1/pay" \
     -H "Content-Type: application/json" -d "{\"paymentId\":\"$PAYMENT_ID\"}"
   curl -s -b jar.txt "$BASE/api/v1/assessments/current/result"
   ```

注意：Postman 依赖 Cookie jar；重放整个 fresh-session 文件夹前先清空 Postman 的 cookies。完整的新会话步骤在 collection 或 `scripts/demo-api-flow.mjs` 里，不需要手工敲。

### 线上地址

<!-- LIVE_URL_START -->
**公网地址**：<https://chuheng-health-assessment.netlify.app>

- 托管在 Netlify（Next.js Runtime），数据库为 Neon PostgreSQL（AWS us-east-1）；Production 与 Deploy Preview 的可见性均为 Public。
- 线上实跑：`node scripts/demo-api-flow.mjs https://chuheng-health-assessment.netlify.app` 走通建会话 → 7 步 → 提交 → 预览 → checkout → `/pay` → premium。
- 两个公开演示会话在线上可直接对比：`unpaid` 返回 `tier=preview`（没有 `details`），`paid` 返回 `tier=premium`（含 `details`）。
- 同一份代码也部署在 Vercel（<https://chuheng-health-assessment.vercel.app>），但 `*.vercel.app` 在中国大陆不可解析/访问，因此对外地址以 Netlify 为准。
- 重新部署：推送 GitHub `main` 后，GitHub Actions 与 Netlify 都会自动构建；Netlify 的 `APP_ORIGIN` 为 `https://chuheng-health-assessment.netlify.app`。
<!-- LIVE_URL_END -->

## 页面截图

| 落地页 | 测评（一屏一题） |
|---|---|
| ![落地页](docs/screenshots/landing-desktop.png) | ![测评第一步](docs/screenshots/quiz-step-1-desktop.png) |
| **免费预览与付费墙** | **模拟支付** |
| ![免费预览](docs/screenshots/result-preview-desktop.png) | ![支付弹窗](docs/screenshots/pay-modal-desktop.png) |
| **已解锁的完整结果** | **移动端完整结果** |
| ![完整结果](docs/screenshots/result-premium-desktop.png) | ![移动端](docs/screenshots/result-premium-mobile.png) |

更多桌面/移动端截图在 [`docs/screenshots`](docs/screenshots)。

## 快速开始

### 要求

- Node.js >= 20.9（本地验证环境为 Node 24）
- pnpm 11（仓库带 `pnpm-lock.yaml`；package scripts 也兼容 npm）
- Docker Desktop（仅用于本地 PostgreSQL 和自动测试数据库）

### 开发

```bash
pnpm install
cp .env.example .env       # 默认值匹配 docker compose 的 chuheng_dev
pnpm db:up                 # postgres:16-alpine，127.0.0.1:5432/chuheng_dev
pnpm db:deploy
pnpm db:seed               # 可选：写入公开演示会话
pnpm dev
```

默认地址 [http://localhost:3000](http://localhost:3000)。若要运行生产构建：

```bash
pnpm build
COOKIE_SECURE=false pnpm start   # 仅本机 HTTP 预览；生产 HTTPS 不要设置
```

Windows PowerShell：

```powershell
$env:COOKIE_SECURE = "false"
pnpm start
```

`COOKIE_SECURE` 只为本地 HTTP 预览而设，默认生产环境为 `true`。

### 环境变量

| 变量 | 用途 | 示例 |
|---|---|---|
| `DATABASE_URL` | 应用运行时数据库（Supabase 使用连接池） | `postgresql://...` |
| `DIRECT_URL` | migration 用的直连数据库 | `postgresql://...` |
| `APP_ORIGIN` | Origin/CSRF 校验的应用源 | `https://your-app.vercel.app` |
| `COOKIE_SECURE` | 仅本地 HTTP 生产构建测试用；默认由 NODE_ENV 决定 | `false` |
| `TEST_DATABASE_URL` | 可选；指向名称以 `_test` 结尾的测试库，CI 使用 | `postgresql://.../chuheng_test` |
| `DEMO_PAID_SESSION_TOKEN` | 可选：覆盖演示用 paid 会话 token | 默认值在 `prisma/seed-demo.ts` |
| `DEMO_UNPAID_SESSION_TOKEN` | 可选：覆盖演示用 unpaid 会话 token | 同上 |

不要把 `.env` 提交到仓库。

## 技术栈与目录

- **前端**：Next.js 16 App Router、React 19、TypeScript、手写 CSS 设计系统（无额外 UI 框架）
- **后端**：Next.js Route Handlers（Node runtime）+ domain/service 分层
- **数据库**：PostgreSQL 16（Supabase 生产）/ Prisma 6
- **校验**：Zod 4；响应使用判别联合类型
- **测试**：Vitest 5 + 真实 PostgreSQL + Playwright 1.66
- **CI**：GitHub Actions（PostgreSQL service）

```text
src/
  app/                        页面 + Route Handlers
    api/v1/...
  components/                 landing 以外的交互组件
  domain/                     纯领域：算法、步骤、目标规则、序列化、错误
  server/
    auth.ts  http.ts  db.ts
    presenters.ts
    services/assessment.ts
    services/result.ts
    services/session.ts
    services/subscription.ts
  lib/api-client.ts           浏览器端 fetch 包装
prisma/
  schema.prisma  migrations/  seed-demo.ts
tests/
  unit/  integration/  e2e/
scripts/
  test.mjs  e2e.mjs  demo-api-flow.mjs  generate-postman.mjs
docs/
  API.md  AI_REVIEW.md  schema.mmd  schema.png
  postman_collection.json  screenshots/
```

### 请求边界

```text
Route Handler（鉴权、Content-Type、16KiB 限制、严格 JSON、错误映射）
  → Service（步骤顺序、revision、订阅、幂等、Prisma 事务）
    → Domain（纯函数：健康算法、目标规则、权限序列化）
      → PostgreSQL（CHECK、部分唯一索引、RLS）
```

Route Handler 不包含业务公式；前端不计算健康结果；非会员看到的字段由服务端序列化器决定。

## 数据库设计

![数据库 Schema](docs/schema.png)

完整可渲染源码：[`docs/schema.mmd`](docs/schema.mmd)。

### 表关系

```text
users 1 ── N auth_sessions
users 1 ── N assessments 1 ── 0..1 assessment_results
users 1 ── 0..1 subscriptions 1 ── N payments
```

| 表 | 责任 | 关键约束 |
|---|---|---|
| `users` | 匿名身份 | 不存姓名、邮箱 |
| `auth_sessions` | 会话 token hash、过期时间 | `token_hash` 唯一；只存 SHA-256 |
| `assessments` | 7 个答案、状态、乐观锁 | 字段 CHECK；`draft` 时 `(user_id)` 部分唯一；`completed` 必须有全部答案 |
| `assessment_results` | 不可变结果快照 | `assessment_id` 唯一；BMI/热量/周期 CHECK；`projection` 为 JSON 数组 |
| `subscriptions` | 当前订阅状态和周期 | `user_id` 唯一；`active` 必须有合法周期 |
| `payments` | 订单与支付流水 | 金额 > 0；币种三位大写；同订阅最多一条 `pending` 支付 |

几个有意的决定：

- **输入和结果分开**：输入可反复编辑，结果只在 submit 时生成一次；算法版本、时间、结果都留在结果快照中。
- **不把 `is_paid` / `subscription_status` 冗余到 users**：权益的唯一真相是订阅表。结果接口实时计算 `effectiveActive = status='active' AND current_period_end > now`。
- **答案用强类型列，不用整块 JSONB**：数据库可以拦非法范围；只有变长的派生数组 `projection` 用 JSONB。
- **部分唯一索引表达业务不变量**：一个用户最多一个草稿；一个订阅最多一个待支付订单。
- **RLS**：六张表启用 RLS 且没有任何 anon/authenticated policy；浏览器拿不到 Supabase 直连，所有访问走服务端 Prisma。RLS 是纵深防御，不代替 API 鉴权。

## API 概览

完整参考（字段、错误码、cURL、幂等语义、访问矩阵）：[`docs/API.md`](docs/API.md)。

| 方法 | 路径 | 说明 |
|---|---|---|
| `POST` | `/api/v1/sessions` | 创建或复用会话（201 新建 / 200 复用） |
| `GET` | `/api/v1/assessments/current` | 返回当前测评，用于进度恢复 |
| `PUT` | `/api/v1/assessments/current/steps/{step}` | 增量保存一个步骤 |
| `POST` | `/api/v1/assessments/current/submit` | 校验完整性、计算并持久化结果 |
| `GET` | `/api/v1/assessments/current/result` | 非会员预览 / 会员完整结果 |
| `POST` | `/api/v1/subscriptions/checkout` | 创建或复用 pending 订单 |
| `POST` | `/api/v1/pay` | 模拟支付确认，激活订阅 |

### 会话与安全

- 匿名会话用 256-bit 随机 token，放 `HttpOnly; SameSite=Lax; Path=/` Cookie；生产环境 `Secure`。
- 数据库只保存 `SHA-256(token)`；URL、查询参数、body 都不接受 userId / token。
- 写接口只接受 `application/json`，请求体上限 16 KiB，严格拒绝未知字段。
- 所有字段先由 Zod 校验；最外层由 PostgreSQL CHECK 再拦一次。
- 浏览器有 `Origin` 时校验同源；`APP_ORIGIN` 与部署自身 origin（含 Vercel preview env）均可接受。
- 所有响应 `Cache-Control: private, no-store`。

### 步骤与乐观锁

步骤固定为 `gender → goal → age → height → weight → target-weight → activity`。

- 保存某步前，前面所有步骤必须已回答（`409 STEP_OUT_OF_ORDER`）。
- 每个 `PUT` 都带 `expectedVersion`；**相同答案重放**即使版本旧也返回 200 幂等 no-op；不同答案 + 旧版本返回 `409 VERSION_CONFLICT`。
- 修改 `goal`、`height` 或 `weight` 使已有目标体重失效时，同一更新内清空 target，`nextStep` 指回 `target-weight`；不会把自相矛盾的草稿留在库里。
- 提交后测评不可修改。

### 非会员拿不到什么

结果响应按会员状态走两条序列化路径，而不是“查全量再删字段”：

```json
{
  "tier": "preview",
  "computedAt": "...",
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
```

会员响应才有 `details`（每日目标、BMR、TDEE、目标日期、周速度、12 周曲线、安全 flags、算法版本）。非会员响应中没有 `details`，连 `targetDate` / `projection` / `bmrKcal` 这些键也不出现。

### 支付

- `checkout` 要求当前测评已完成且有安全计划；服务端决定价格/币种/期限。客户端只传 `planCode`。
- `/pay` 只接收 `paymentId`，必须属于当前用户；不接收金额或状态。
- 事务内用条件更新和行锁推进：payment `pending → succeeded`，subscription `pending → active`；周期从支付时刻起 30 天。
- 重复 `/pay` 返回 200，不延长周期；并发 `/pay` 只激活一次。
- 订阅过期后结果自动按 effective status 回退到 preview；重新 checkout 可买新周期。
- 支付只对状态机和结算 service 负责；没有真实资金链路。生产接入真实 PSP 时，应新增独立验签 webhook 并复用同一 settlement 逻辑，不能把用户会话当作支付渠道的信任来源。

## 健康算法

实现：[`src/domain/algorithm.ts`](src/domain/algorithm.ts)。所有公式为估算，不构成医疗诊断或效果保证。

- BMI：`weightKg / (heightCm / 100)^2`，保留两位小数，按 18.5 / 25 / 30 分类。
- BMR：Mifflin-St Jeor
  - 男：`10w + 6.25h − 5a + 5`
  - 女：`10w + 6.25h − 5a − 161`
- 活动系数：0 天 1.2；1–2 天 1.375；3–4 天 1.55；5–6 天 1.725；7 天 1.9。
- 每日目标：
  - 减重：`min(500, TDEE×20%)` 缺口，且不低于安全下限（女 1200 / 男 1500）和 BMR；
  - 增重：`min(300, TDEE×10%)` 盈余；
  - 维持：TDEE。
- 安全无法同时满足时返回 null 目标 + `planFlags`（`NO_SAFE_DEFICIT` / `REQUIRES_PROFESSIONAL_REVIEW`），不生成目标日期，前端不提供购买入口。
- 目标日期用**取整后的实际每日目标**与 TDEE 的差值计算，周速度 `= 热量差 × 7 / 7700`，向上取整到周，`asOfDate + 7×周数`；不使用客户端日期。
- 预测曲线按同一周速度生成 0–12 周，体重/ BMI 逐点四舍五入；维持目标生成 12 周平线。
- 示例（30 岁女性，165cm，65kg，目标 58kg，每周运动 3 天）：BMI 23.88，BMR 1370，TDEE 2120，每日目标 1700，每周约 0.38kg，约 19 周，目标日期为提交日 + 133 天。

目标体重规则：

- 减重：目标 < 当前体重且目标 BMI >= 18.5
- 增重：目标 > 当前体重且目标 BMI <= 40
- 维持：目标必须等于当前体重

## 测试与质量

### 一键运行

```bash
pnpm test                  # 单元 + 集成，自动启动一次性 PostgreSQL 16，跑 migration，跑完清理
pnpm test:coverage         # 同上，并带覆盖率门槛
pnpm test:e2e              # 自动准备测试库 → seed → build → next start → Playwright
```

本机需要 Docker；CI 使用 GitHub Actions 的 PostgreSQL service，并通过 `TEST_DATABASE_URL` 跳过容器启动。测试脚本强制数据库名以 `_test` 结尾，防止误连开发/生产库。

### 覆盖范围

| 层 | 文件数 | 测试数 | 重点 |
|---|---:|---:|---|
| 算法、输入 schema、目标规则、权限序列化、权益判断 | 5 | 48 | 手算基准、全部边界、非法输入、安全下限、目标临界值、预览无字段泄漏 |
| 会话 / 步骤 / 提交结果 / 支付 / 并发 / HTTP / DB 约束 | 6 | 45 | 中断恢复、乱序/重复/旧版本、并发、幂等支付、越权、注入、数据库防线 |
| Playwright E2E | 1 | 2 | 真实浏览器：填三步刷新恢复 → 完成 → 预览无受保护字段 → 支付 → 完整结果；演示会话对比 |

手工验证的算法基准：

- 女性：BMI 23.88 / BMR 1370 / TDEE 2120 / 目标 1700 / 19 周 / 2027-05-07；
- 男性增重：BMR 1643 / TDEE 2550 / 目标 2810 / 34 周；
- 安全边界：TDEE 低于安全下限、热量下限导致无安全缺口、12 周内提前达成目标；
- BMI 分类、运动系数、目标 BMI 18.5 / 40、身体输入范围上下界。

### 并发与幂等被显式测试

- 两个不同步骤写入同版本 → 一个成功、一个 409；
- 两个相同步骤写入 → 都 200、只有一个版本递增；
- 并发提交 → 只有一个结果行；
- 并发 checkout → 只有一个 pending payment；
- 并发 `/pay` → 只有一个成功激活，第二次返回 `alreadyPaid`，周期不延长。

### 数据库防线也被测试

测试不只调用 API：它绕过 service 直接写 Prisma 验证：

- 年龄 / 身高越界被 CHECK 拒绝；
- 不完整答案无法被标记 completed；
- 同一用户不能有两个 draft；
- 同一订阅不能有两个 pending payment；
- 负数金额、非法币种、非法 active 周期、succeeded 但无 paidAt 被拒绝；
- 重复 token hash 被拒绝。

### 覆盖率

最近一次本地运行（Vitest v8，范围为核心 `domain` + 服务层 + auth，不包括 UI 与薄 Route Handler）：

| 指标 | 实际 | 门槛 |
|---|---:|---:|
| Statements | 91.66% | 90% |
| Branches | 84.81% | 80% |
| Functions | 94.59% | 90% |
| Lines | 94.54% | 90% |

覆盖率不是目标本身。本次还做了变异自检：改坏 BMI 阈值、把 `details` 塞回 preview、忽略订阅结束时间，三种改动都会让对应测试失败（记录见 [`docs/VERIFICATION.md`](docs/VERIFICATION.md)）。

### 没有覆盖 / 故意不做的

- **真实支付网关**：签名 webhook、3DS、退款、拒付、自动续费。本期是 mock；引入真实资金流需要新的威胁模型和验收标准。
- **真实账号体系**：邮箱/手机登录、跨设备恢复、账号合并。匿名漏斗是产品边界；丢 Cookie 即丢失该匿名会话访问权。
- **限流 / DDoS / 反作弊**：需要边缘或 Redis 基础设施；不属于本次 2 天范围。
- **并发压测**：只做了正确性并发测试，没有做容量/延迟压测。
- **临床 / 营养学验证**：公式是通用估算；页面明示免责声明，不代替医生或注册营养师。
- **时区本地化**：结果日期按 UTC 日期生成，跨时区边界可能差一天；目标日期本身是估算。
- **RLS 的独立集成测试**：RLS 是服务端 Prisma 之外的纵深防御；当前测试验证的是 CHECK、唯一索引和 API 鉴权。
- **完整无障碍审计**：有语义标签、键盘可操作、`prefers-reduced-motion`，但没有做完整 WCAG 审计。
- **浏览器矩阵**：Playwright 用 Chromium；移动端做过 390×844 实测，但没有 Safari/Firefox 矩阵。

原因很直接：2 天里优先保证「录入 → 存储 → 计算 → 鉴权 → 支付」这一竖切面真实、可验证；其余明确列为后续工作。

### CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) 两个 job：

1. `quality`：PostgreSQL 16 service → install → Prisma generate → lint → typecheck → 覆盖率测试 → production build；
2. `e2e`：PostgreSQL 16 service → Playwright Chromium → `pnpm test:e2e`。

远端已实际运行通过：[Actions 运行记录](https://github.com/knight-hue/chuheng-health-assessment/actions/runs/51911642758)（`quality` 与 `e2e` 两个 job 均 success）；README 顶部已加 Actions badge。

本地验证记录见 [`docs/VERIFICATION.md`](docs/VERIFICATION.md)。

## 部署（当前线上：Netlify + Neon；备选：Vercel + Supabase）

当前线上环境是 **Netlify（Next.js Runtime）+ Neon PostgreSQL（us-east-1）**，步骤如下：

1. 在 Netlify 用 GitHub 登录 → Import from Git → 授权 Netlify GitHub App 访问 `chuheng-health-assessment` 仓库 → 导入，构建命令用默认的 `pnpm run build`，发布目录 `.next`（Next.js Runtime 由 Netlify 自动安装）。
2. 环境变量：`DATABASE_URL` 为 Neon 连接池串（`?sslmode=require&pgbouncer=true&connection_limit=1`），`DIRECT_URL` 为直连串（`?sslmode=require`），`APP_ORIGIN=https://chuheng-health-assessment.netlify.app`；两个数据库串设为 Secret。
3. 在本地用同一组连接串执行 `pnpm db:deploy` 与 `pnpm db:seed`（建表 + 写入两条公开演示会话）。
4. 部署后到 Manage → Who can see it → Edit visibility，把 Production 与 Deploy Preview visibility 设为 **Public**（新应用默认 Private）。
5. 线上验收：`node scripts/demo-api-flow.mjs https://chuheng-health-assessment.netlify.app`；带两个演示 Cookie 分别请求 `/api/v1/assessments/current/result` 核对 `preview` 与 `premium`。

下面保留 Vercel + Supabase 的部署步骤：Vercel 部署本身已验证成功，但 `*.vercel.app` 在中国大陆不可达，仅作备选。

### 备选部署：Vercel + Supabase

### 1. Supabase PostgreSQL

1. 新建 Supabase 项目（PostgreSQL 16；选择离 Vercel 区域近的 region）。
2. 本项目只把 Supabase 当数据库：**不使用**浏览器端 Supabase client、不使用 anon key；所有访问走服务端 Prisma。
3. 复制连接串：
   - `DATABASE_URL`：使用 Supabase 连接池（transaction pooler，通常 6543 端口，加 `?pgbouncer=true&connection_limit=1`）；
   - `DIRECT_URL`：使用直连/会话连接，供 Prisma migration 使用。
4. 在本地临时设置生产连接串后执行：

   ```bash
   pnpm db:deploy
   ```

   该命令会应用 `prisma/migrations` 中已提交的 SQL：建表、CHECK、部分唯一索引，以及开启 RLS 且不建 anon policy。
5. 可选：对生产库执行 `pnpm db:seed` 创建演示会话（公开凭据，只放合成数据）。

### 2. Vercel

1. 将仓库导入 Vercel（Framework Preset: Next.js；Node runtime）。
2. 环境变量：
   - `DATABASE_URL`：连接池 URL
   - `DIRECT_URL`：直连 URL
   - `APP_ORIGIN`：例如 `https://chuheng.vercel.app`
   - **不要**在 HTTPS 生产环境设置 `COOKIE_SECURE=false`
3. Deploy。构建使用 `pnpm install && pnpm build`；migration 不在构建中执行，避免多个 deployment 同时迁移同一个库。
4. 生产 app 与 Supabase region 尽量接近；所有 API route 固定 Node.js runtime。
5. 部署完成后跑一次：

   ```bash
   node scripts/demo-api-flow.mjs https://<your-domain>
   ```

   检查 preview → checkout → `/pay` → premium 的时延和 Cookie 行为。

如果使用 Vercel Preview Deployment，`Origin` 校验会接受 Vercel 注入的 `VERCEL_URL` 等自身部署域名；本地开发使用 `APP_ORIGIN=http://localhost:3000`。公共演示若绑定自定义域名，把 `APP_ORIGIN` 设置成该 HTTPS origin。

## 演示数据与脚本

- `pnpm db:seed` / `npx tsx prisma/seed-demo.ts`：写入两条公开演示会话；重复执行会重建它们，不影响其他用户。
- `node scripts/demo-api-flow.mjs <baseUrl>`：新会话完整 API 流程；会实际写入数据并完成模拟支付。
- `node scripts/generate-postman.mjs`：重新生成 [`docs/postman_collection.json`](docs/postman_collection.json)。
- `node scripts/capture-screens.mjs`：重新截取落地页（需本机服务已启动）。
- `scripts/manual-flow.mjs` / `scripts/capture-mobile-flow.mjs`：桌面和移动端手工回归 + 截图。

## AI 使用复盘

完整版：[`docs/AI_REVIEW.md`](docs/AI_REVIEW.md)。简要：

- **数据库建模**：AI 先生成六表方案；评审后补上字段 CHECK、部分唯一索引、结果快照/订阅权益分离、RLS 无 policy，以及「答案类型化，只有 `projection` 用 JSONB」。
- **类型**：Zod 输入 schema 是单一事实源，TypeScript 类型从它推导；结果按 preview/premium 判别联合；AI 负责骨架，最终由 `tsc --noEmit` 和测试验证。
- **Mock 数据**：AI 生成边界/非法画像；演示数据用固定 token 的合成会话；期望值用手工计算，不用被测函数自证。
- **测试**：AI 生成矩阵草稿与 E2E，然后由真实 PostgreSQL、独立断言和失败时的负向断言验收。

两次真实被否决的 AI 产出：

1. **测试错误**：AI 写的“订阅过期”测试只把 `current_period_end` 改到过去，导致 `end < start`，被数据库 `subscriptions_active_has_period` CHECK 拒绝。处理是修测试夹具（同时回拨 start），**不是削弱约束**；随后补上过期后回退预览、旧支付不延期、重新 checkout 的完整验证。
2. **方案错误**：AI 初版方案允许“目标与当前体重方向不一致”的草稿入库、提交时再失败。细化时否决，改为在 `goal` / `height` / `weight` 变化导致目标失效时，于同一乐观锁更新里清空目标，让恢复语义明确、库里不留矛盾状态。

## 已知限制

- 匿名会话没有跨设备恢复；没有邮箱/手机号账号。
- 支付是演示状态机，不会产生真实扣款、退款或续费。
- 没有速率限制；公开部署前应在边缘或 Redis 增加限流。
- 结果日期使用 UTC 日期；未做本地时区显示。
- 单次测评只支持一题一屏的固定 7 步；问卷/算法版本字段已预留，版本迁移脚本尚未实现。
- 线上运行在 Netlify 免费档 + Neon 免费档（AWS us-east-1）：Neon 冷启动有秒级延迟，Netlify 有免费额度限制；`*.vercel.app` 的部署因中国大陆网络不可达，不作为对外地址。
- 匿名会话只存在 Cookie 中，清除 Cookie 或跨设备后不能恢复；没有账号体系。

## Credits

- 字体：Fraunces、Manrope（Fontsource / SIL Open Font License）
- 图片：Unsplash（静坐照片 ID `1506126613408-eca07ce68773`、食物照片 ID `1490645935967-10de6ba17061`）
- 本实现不代表 BetterMe；仅借鉴健康测评漏斗的数据流与付费节点。
