import { expect, test } from "@playwright/test";

const PAID_TOKEN =
  process.env.DEMO_PAID_SESSION_TOKEN ??
  "paid_qwU119z3FvWAdMBHjsWg7bvgA6vKWAW_1V-V2hoUA2U";
const UNPAID_TOKEN =
  process.env.DEMO_UNPAID_SESSION_TOKEN ??
  "unpaid_KVJ_LZ2fKHGZgIEOUtdKy-NHqypZ-OJAN2qjj7ZBKbE";

async function useSessionCookie(page: import("@playwright/test").Page, token: string) {
  const currentUrl = page.url();
  const origin = new URL(currentUrl).origin;
  await page.context().addCookies([
    {
      name: "ch_session",
      value: token,
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
      secure: origin.startsWith("https://"),
    },
  ]);
}

test("full funnel: persist, resume after refresh, gated preview, pay, full result", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/");
  await expect(page.getByTestId("start-cta")).toBeVisible();
  await page.getByTestId("start-cta").click();
  await page.waitForURL("**/quiz");

  await page.getByTestId("choice-female").click();
  await page.getByTestId("continue-button").click();
  await page.getByTestId("choice-lose_weight").click();
  await page.getByTestId("continue-button").click();
  await page.getByTestId("input-ageYears").fill("30");
  await page.getByTestId("continue-button").click();
  await page.getByTestId("input-heightCm").fill("165");
  await page.getByTestId("continue-button").click();
  await expect(page.getByTestId("input-weightKg")).toBeVisible();

  // Simulate closing/reopening in the middle of the funnel.
  await page.reload();
  await expect(page.getByTestId("input-weightKg")).toBeVisible();
  await expect(page.getByText("已恢复上次的进度")).toBeVisible();

  await page.getByTestId("input-weightKg").fill("65");
  await page.getByTestId("continue-button").click();
  await page.getByTestId("input-targetWeightKg").fill("58");
  await page.getByTestId("continue-button").click();
  await page.getByTestId("activity-3").click();

  const previewResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/assessments/current/result") &&
      response.request().method() === "GET" &&
      response.status() === 200,
  );
  const resultPagePromise = page.waitForURL("**/result");
  await page.getByTestId("continue-button").click();
  await resultPagePromise;
  await expect(page.getByTestId("preview-result")).toBeVisible();

  const previewResponse = await previewResponsePromise;
  const previewBody = (await previewResponse.json()) as {
    data: Record<string, unknown>;
  };
  expect(previewBody.data.tier).toBe("preview");
  expect(previewBody.data.details).toBeUndefined();
  const previewJson = JSON.stringify(previewBody);
  expect(previewJson).not.toContain('"details"');
  expect(previewJson).not.toContain('"targetDate"');
  expect(previewJson).not.toContain('"projection"');
  expect(previewJson).not.toContain('"dailyCalorieTargetKcal"');
  expect(previewJson).not.toContain('"bmrKcal"');
  expect(previewJson).not.toContain('"tdeeKcal"');

  await expect(page.getByTestId("paywall")).toBeVisible();
  await expect(page.getByTestId("trend-chart")).toHaveCount(0);
  await expect(page.getByTestId("target-date")).toHaveCount(0);

  await page.getByTestId("unlock-button").click();
  await expect(page.getByTestId("pay-modal")).toBeVisible();
  await expect(page.getByTestId("pay-modal")).toContainText("模拟支付");
  await expect(page.getByTestId("pay-modal")).toContainText("¥39");

  await page.getByTestId("confirm-pay").click();
  await expect(page.getByTestId("premium-result")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("pay-modal")).toHaveCount(0);
  await expect(page.getByTestId("target-date")).toBeVisible();
  await expect(page.getByTestId("trend-chart")).toBeVisible();
  await expect(page.getByTestId("paywall")).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId("premium-result")).toBeVisible();
  await expect(page.getByTestId("target-date")).toBeVisible();
  await expect(page.getByTestId("preview-result")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test("seeded demo sessions show gated preview vs unlocked result", async ({
  browser,
}) => {
  const paidContext = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: "zh-CN",
    viewport: { width: 1440, height: 1000 },
  });
  const paidPage = await paidContext.newPage();
  await paidPage.goto("/");
  await useSessionCookie(paidPage, PAID_TOKEN);
  await paidPage.goto("/result");
  await expect(paidPage.getByTestId("premium-result")).toBeVisible();
  await expect(paidPage.getByTestId("target-date")).toBeVisible();
  await expect(paidPage.getByTestId("trend-chart")).toBeVisible();
  await paidContext.close();

  const unpaidContext = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: "zh-CN",
    viewport: { width: 1440, height: 1000 },
  });
  const unpaidPage = await unpaidContext.newPage();
  await unpaidPage.goto("/");
  await useSessionCookie(unpaidPage, UNPAID_TOKEN);
  await unpaidPage.goto("/result");
  await expect(unpaidPage.getByTestId("preview-result")).toBeVisible();
  await expect(unpaidPage.getByTestId("paywall")).toBeVisible();
  await expect(unpaidPage.getByTestId("target-date")).toHaveCount(0);
  await unpaidContext.close();
});
