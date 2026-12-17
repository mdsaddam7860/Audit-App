import { chromium } from "playwright";
import { validateSafeUrl } from "../lib/ssrf.js";
import { logger } from "../config/logger.js";
import type { AuditChannel } from "./geminiAuditor.js";

async function dismissSocialPopups(page: import("playwright").Page) {
  try {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  } catch {
    // ignore
  }

  const closeSelectors = [
    '[aria-label="Close"]',
    '[aria-label="Dismiss"]',
    'button[aria-label="Close"]',
    'div[role="dialog"] button[aria-label="Close"]',
    'button:has-text("Not Now")',
    'button:has-text("Accept All")',
    'button:has-text("Accept all")',
    'button:has-text("Allow all cookies")',
    'button:has-text("Decline optional cookies")',
  ];

  for (const selector of closeSelectors) {
    try {
      const el = page.locator(selector).first();
      if (await el.isVisible({ timeout: 500 })) {
        await el.click({ timeout: 1000 });
        await page.waitForTimeout(400);
      }
    } catch {
      // ignore
    }
  }
}

async function dismissGoogleConsentOnly(page: import("playwright").Page) {
  const consentSelectors = [
    'button:has-text("Accept all")',
    'button:has-text("Reject all")',
    'form[action*="consent"] button',
  ];
  for (const selector of consentSelectors) {
    try {
      const el = page.locator(selector).first();
      if (await el.isVisible({ timeout: 800 })) {
        await el.click({ timeout: 1500 });
        await page.waitForTimeout(1200);
        break;
      }
    } catch {
      // ignore
    }
  }
}

export async function capturePageSafely(
  url: string,
  channel: AuditChannel = "website"
): Promise<{ screenshot: Buffer; html: string; extraMetrics?: Record<string, unknown> }> {
  const safeUrl = await validateSafeUrl(url);
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-blink-features=AutomationControlled",
    ],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "en-US",
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });
    const page = await context.newPage();

    await page.route("**/*", async (route) => {
      try {
        await validateSafeUrl(route.request().url());
        await route.continue();
      } catch (err) {
        logger.warn("SSRF blocked subrequest", { url: route.request().url(), err: String(err) });
        await route.abort("blockedbyclient");
      }
    });

    const response = await page.goto(safeUrl, { waitUntil: "domcontentloaded", timeout: 35_000 });
    if (!response) throw new Error(`No response from ${safeUrl}`);

    await validateSafeUrl(page.url());
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(2000);

    // Special handling for Google Business Profile (Google Maps)
    if (channel === "gmb") {
      await dismissGoogleConsentOnly(page);
      // Wait for the business profile side panel to render
      const panel = page.locator('div[role="main"]').first();
      await panel.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
      await page.waitForTimeout(1500);

      const gmbMetrics = await page.evaluate(() => {
        const title = document.querySelector("h1")?.textContent?.trim() || "";
        const ratingEl = document.querySelector('div[role="main"] span[aria-hidden="true"]');
        const rating = ratingEl?.textContent?.trim() || "";
        const reviewsBtn = Array.from(document.querySelectorAll('div[role="main"] button')).find((b) =>
          /review/i.test(b.getAttribute("aria-label") || b.textContent || "")
        );
        const reviews = reviewsBtn?.getAttribute("aria-label") || reviewsBtn?.textContent?.trim() || "";
        const categoryBtn = document.querySelector('div[role="main"] button[jsaction*="category"]');
        const category = categoryBtn?.textContent?.trim() || "";
        const addressBtn = document.querySelector('button[data-item-id="address"]');
        const address = addressBtn?.getAttribute("aria-label")?.replace(/^Address:\s*/i, "") || "";
        return { title, rating, reviews, category, address };
      });

      const html = await page.content();
      let screenshot: Buffer;
      if (await panel.isVisible().catch(() => false)) {
        screenshot = await panel.screenshot({ type: "png" });
      } else {
        screenshot = await page.screenshot({ fullPage: false, type: "png" });
      }
      return { screenshot, html, extraMetrics: gmbMetrics };
    }

    // Standard handling for Website / Instagram / Facebook / YouTube / LinkedIn
    await dismissSocialPopups(page);

    await page.evaluate(async () => {
      window.scrollTo(0, Math.min(document.body.scrollHeight, 1200));
    });
    await page.waitForTimeout(800);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);

    const html = await page.content();
    const screenshot = await page.screenshot({ fullPage: true, type: "png" });
    return { screenshot, html };
  } finally {
    await browser.close();
  }
}
