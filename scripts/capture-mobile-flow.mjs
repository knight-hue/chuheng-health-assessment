#!/usr/bin/env node
/**
 * Mobile QA helper: walks the funnel at 390x844, writes screenshots, and
 * reports horizontal overflow. Not part of the default test suite.
 */
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const baseUrl = process.argv[2] ?? "http://localhost:3000";
const outputDir = path.resolve(process.cwd(), "docs/screenshots");
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
  locale: "zh-CN",
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

const noOverflow = async (label) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  console.log(`${label}: horizontal overflow = ${overflow}px`);
  if (overflow > 2) process.exitCode = 1;
};

try {
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await noOverflow("landing");
  await page.screenshot({ path: path.join(outputDir, "landing-mobile.png") });

  await page.getByTestId("start-cta").click();
  await page.waitForURL("**/quiz");
  await page.getByTestId("choice-female").waitFor();
  await page.waitForTimeout(600);
  await noOverflow("quiz step 1");
  await page.screenshot({ path: path.join(outputDir, "quiz-step-1-mobile.png") });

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
  await page.getByTestId("input-targetWeightKg").fill("58");
  await page.getByTestId("continue-button").click();
  await page.getByTestId("activity-3").click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outputDir, "quiz-step-7-mobile.png") });
  await noOverflow("quiz step 7");
  await page.getByTestId("continue-button").click();
  await page.getByTestId("analyzing").waitFor();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(outputDir, "analyzing-mobile.png") });
  await page.waitForURL("**/result", { timeout: 15000 });
  await page.getByTestId("preview-result").waitFor();
  await page.waitForTimeout(500);
  await noOverflow("preview result");
  await page.screenshot({ path: path.join(outputDir, "result-preview-mobile.png") });
  await page.screenshot({ path: path.join(outputDir, "result-preview-mobile-full.png"), fullPage: true });

  await page.getByTestId("unlock-button").scrollIntoViewIfNeeded();
  await page.getByTestId("unlock-button").click();
  await page.getByTestId("pay-modal").waitFor();
  await page.waitForTimeout(350);
  await noOverflow("pay modal");
  await page.screenshot({ path: path.join(outputDir, "pay-modal-mobile.png") });
  await page.getByTestId("confirm-pay").click();
  await page.getByTestId("premium-result").waitFor({ timeout: 15000 });
  await page.waitForTimeout(4600);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await noOverflow("premium result");
  await page.screenshot({ path: path.join(outputDir, "result-premium-mobile.png") });
  await page.screenshot({ path: path.join(outputDir, "result-premium-mobile-full.png"), fullPage: true });
  console.log("Mobile flow completed. Errors:", errors.length ? errors : "none");
} catch (error) {
  console.error("Mobile flow failed:", error.message);
  console.error("URL:", page.url());
  console.error("Errors:", errors);
  process.exitCode = 1;
} finally {
  await browser.close();
}
