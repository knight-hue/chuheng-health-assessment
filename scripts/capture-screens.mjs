#!/usr/bin/env node
/**
 * Developer helper: captures the landing page at desktop and mobile widths.
 * Usage: node scripts/capture-screens.mjs [baseUrl]
 */
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const baseUrl = process.argv[2] ?? "http://localhost:3000";
const outputDir = path.resolve(process.cwd(), "docs/screenshots");

await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  await desktop.goto(baseUrl, { waitUntil: "networkidle" });
  await desktop.evaluate(() => document.fonts.ready);
  await desktop.waitForTimeout(600);
  await desktop.screenshot({ path: path.join(outputDir, "landing-desktop.png") });
  await desktop.evaluate(async () => {
    const step = Math.max(400, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 70));
    }
    window.scrollTo(0, 0);
  });
  await desktop.waitForTimeout(400);
  await desktop.screenshot({ path: path.join(outputDir, "landing-desktop-full.png"), fullPage: true });

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true });
  await mobile.goto(baseUrl, { waitUntil: "networkidle" });
  await mobile.evaluate(() => document.fonts.ready);
  await mobile.waitForTimeout(600);
  await mobile.screenshot({ path: path.join(outputDir, "landing-mobile.png") });
  await mobile.evaluate(async () => {
    const step = Math.max(400, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 70));
    }
    window.scrollTo(0, 0);
  });
  await mobile.waitForTimeout(400);
  await mobile.screenshot({ path: path.join(outputDir, "landing-mobile-full.png"), fullPage: true });
  console.log(`Saved screenshots to ${outputDir}`);
} finally {
  await browser.close();
}
