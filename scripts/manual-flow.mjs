#!/usr/bin/env node
/**
 * Manual smoke + screenshot helper for the full funnel.
 * It uses the running server at BASE_URL (default http://127.0.0.1:3000).
 */
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const baseUrl = process.argv[2] ?? "http://localhost:3000";
const outputDir = path.resolve(process.cwd(), "docs/screenshots");
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(`console: ${message.text()}`);
});

try {
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  const tunnelWarning = page.getByText(/Continue to Site/i);
  if (await tunnelWarning.count()) {
    await tunnelWarning.first().click();
    await page.waitForLoadState("domcontentloaded");
  }
  await page.getByTestId("start-cta").waitFor({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(async () => {
    const step = Math.max(400, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 70));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outputDir, "landing-desktop.png") });
  await page.screenshot({ path: path.join(outputDir, "landing-desktop-full.png"), fullPage: true });

  await page.getByTestId("start-cta").click();
  await page.waitForURL("**/quiz");
  await page.getByTestId("choice-female").waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(outputDir, "quiz-step-1-desktop.png") });

  await page.getByTestId("choice-female").click();
  await page.getByTestId("continue-button").click();
  await page.getByTestId("choice-lose_weight").click();
  await page.getByTestId("continue-button").click();
  await page.getByTestId("input-ageYears").fill("30");
  await page.getByTestId("continue-button").click();
  await page.getByTestId("input-heightCm").fill("165");
  await page.getByTestId("continue-button").click();
  await page.getByTestId("input-weightKg").fill("65");
  await page.getByTestId("continue-button").click();
  await page.getByTestId("input-targetWeightKg").waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(outputDir, "quiz-step-6-desktop.png") });
  await page.getByTestId("input-targetWeightKg").fill("58");
  await page.getByTestId("continue-button").click();
  await page.getByTestId("activity-3").waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(outputDir, "quiz-step-7-desktop.png") });
  await page.getByTestId("activity-3").click();
  await page.getByTestId("continue-button").click();
  await page.getByTestId("analyzing").waitFor();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(outputDir, "analyzing-desktop.png") });
  await page.waitForURL("**/result", { timeout: 15000 });
  await page.getByTestId("preview-result").waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outputDir, "result-preview-desktop.png") });
  await page.screenshot({ path: path.join(outputDir, "result-preview-desktop-full.png"), fullPage: true });

  await page.getByTestId("unlock-button").click();
  await page.getByTestId("pay-modal").waitFor();
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(outputDir, "pay-modal-desktop.png") });
  await page.getByTestId("confirm-pay").click();
  await page.getByTestId("premium-result").waitFor({ timeout: 15000 });
  await page.waitForTimeout(4600);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outputDir, "result-premium-desktop.png") });
  await page.screenshot({ path: path.join(outputDir, "result-premium-desktop-full.png"), fullPage: true });

  console.log("Flow completed. URL:", page.url());
  console.log("Errors:", errors.length ? errors : "none");
} catch (error) {
  console.error("Flow failed:", error.message);
  console.error("Page URL:", page.url());
  console.error("Body excerpt:", (await page.locator("body").innerText().catch(() => "")).slice(0, 1200));
  console.error("Errors:", errors);
  process.exitCode = 1;
} finally {
  await browser.close();
}
