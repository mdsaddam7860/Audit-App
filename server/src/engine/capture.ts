/**
 * capture.ts — full-page / GMB side-panel screenshot capture
 * (port of screenshot_engine.py, using Playwright for Node).
 *
 * One browser is shared per audit; each channel gets its own context.
 * Every network request made by the page passes the SSRF guard.
 */
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import { validateSafeUrl } from "../lib/ssrf.js";
import { logger } from "../config/logger.js";
import { resolveChromiumPath } from "../lib/chromiumPath.js";
import type { UnifiedEngineChannel } from "../lib/channelTargets.js";

export interface ChannelMetrics {
  channel: string;
  title_or_handle: string;
  followers_or_reviews: string;
  phone_number: string;
  address: string;
  bio_or_headline: string;
}

export interface CaptureResult {
  /** Full-quality PNG (stored, shown in the PDF). */
  png: Buffer;
  /** Smaller JPEG sent to Gemini to keep the request light. */
  aiImage: Buffer;
  url: string;
  metrics: ChannelMetrics;
}

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function launchAuditBrowser(): Promise<Browser> {
  const executablePath = resolveChromiumPath();
  return chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-blink-features=AutomationControlled",
      "--disable-infobars",
      "--window-size=1920,1080",
    ],
  });
}

/** Normalises user input into a full URL (port of normalize_target_url). */
export function normalizeTarget(raw: string, channel: UnifiedEngineChannel): { url: string } {
  const t = raw.trim();
  if (channel === "instagram") {
    let handle = t
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
      .replace(/^@/, "")
      .replace(/^\/+|\/+$/g, "");
    handle = (handle.split("?")[0] ?? "").split("/")[0]?.trim() ?? "";
    return { url: handle ? `https://www.instagram.com/${handle}/` : t };
  }
  if (channel === "facebook") {
    return { url: /^https?:\/\//i.test(t) ? t : `https://www.facebook.com/${t.replace(/^\/+/, "")}` };
  }
  if (channel === "gmb") {
    return { url: /^https?:\/\//i.test(t) ? t : `https://www.google.com/maps/search/${encodeURIComponent(t)}` };
  }
  return { url: /^https?:\/\//i.test(t) ? t : `https://${t}` };
}

const DISMISS_SELECTORS = [
  'button:has-text("Allow essential and optional cookies")',
  'button:has-text("Allow all cookies")',
  'button:has-text("Decline optional cookies")',
  'button:has-text("Only allow essential cookies")',
  'button:has-text("Allow cookies")',
  'button:has-text("Accept all")',
  'button:has-text("Allow all")',
  'button:has-text("I agree")',
  'button:has-text("Accept")',
  'button[id*="cookie"]',
  'button[class*="cookie"]',
  'button:has-text("Not Now")',
  'a:has-text("Not Now")',
  'div[aria-label="Close"]',
  'div[aria-label="close"]',
  'div[role="button"][aria-label="Close"]',
  'i[aria-label="Close"]',
];

async function isVisible(loc: Locator, timeout: number): Promise<boolean> {
  return loc
    .waitFor({ state: "visible", timeout })
    .then(() => true)
    .catch(() => false);
}

async function smoothScroll(page: Page, durationSec = 2.5): Promise<void> {
  try {
    const steps = 15;
    const delay = (durationSec * 1000) / steps;
    for (let i = 1; i <= steps; i++) {
      await page.evaluate((f) => window.scrollTo(0, document.body.scrollHeight * f), i / steps);
      await sleep(delay);
    }
    await sleep(500);
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(500);
  } catch (err) {
    logger.warn("Smooth scroll warning", { err: String(err) });
  }
}

async function extractMetrics(page: Page, channel: UnifiedEngineChannel): Promise<ChannelMetrics> {
  const m: ChannelMetrics = {
    channel,
    title_or_handle: "N/A",
    followers_or_reviews: "N/A",
    phone_number: "N/A",
    address: "N/A",
    bio_or_headline: "N/A",
  };
  const ogDesc = async () =>
    page.locator('meta[property="og:description"]').first().getAttribute("content", { timeout: 1200 }).catch(() => null);
  const bodyText = async () => page.locator("body").innerText({ timeout: 3000 }).catch(() => "");

  try {
    if (channel === "instagram") {
      const og = await ogDesc();
      if (og) {
        const f = /([\d.,KkMm]+)\s*Followers/i.exec(og)?.[1];
        const p = /([\d.,KkMm]+)\s*Posts/i.exec(og)?.[1];
        if (f) m.followers_or_reviews = `${f} Followers${p ? ` / ${p} Posts` : ""}`;
      }
      if (m.followers_or_reviews === "N/A") {
        const f = /([\d.,KkMm]+)\s*followers/i.exec(await bodyText())?.[1];
        if (f) m.followers_or_reviews = `${f} Followers`;
      }
      const title = await page.title().catch(() => "");
      m.title_or_handle = title.includes("•") ? title.split("•")[0]!.trim() : title.trim() || "N/A";
    } else if (channel === "facebook") {
      const og = await ogDesc();
      if (og) {
        const f = /([\d.,KkMm]+)\s*(?:follower|like|पसंद)/i.exec(og)?.[1];
        if (f) m.followers_or_reviews = `${f} Likes / Followers`;
      }
      if (m.followers_or_reviews === "N/A") {
        const f = /([\d.,KkMm]+)\s*(?:likes?|followers?|पसंद)/i.exec(await bodyText())?.[1];
        if (f) m.followers_or_reviews = `${f} Likes / Followers`;
      }
      const title = await page.title().catch(() => "");
      m.title_or_handle = (title.split("|")[0] ?? "").split("-")[0]!.trim() || "N/A";
    } else if (channel === "gmb") {
      const text = await page.locator('div[role="main"]').first().innerText({ timeout: 3000 }).catch(() => "");
      const rating = /(\d\.\d)/.exec(text)?.[1] ?? "";
      const revs = /([\d,]+)\s*reviews?/i.exec(text)?.[1] ?? /\(([\d,]+)\)/.exec(text)?.[1] ?? "";
      if (rating || revs) m.followers_or_reviews = `${rating || "N/A"} Stars${revs ? ` (${revs} Reviews)` : ""}`;
      const phone = /(\d{5}\s*\d{5}|\d{3,5}[\s-]\d{6,8}|\+?\d{10,12})/.exec(text)?.[1];
      if (phone) m.phone_number = phone;
      const h1 = await page.locator("h1").first().innerText({ timeout: 1000 }).catch(() => "");
      if (h1) m.title_or_handle = h1.trim();
    }
  } catch (err) {
    logger.warn("DOM metric extraction note", { channel, err: String(err) });
  }
  return m;
}

async function dismissOverlays(page: Page, channel: UnifiedEngineChannel): Promise<void> {
  try {
    await page.keyboard.press("Escape");
    await sleep(300);
    for (const sel of DISMISS_SELECTORS) {
      try {
        const btn = page.locator(sel).first();
        if (await isVisible(btn, 400)) {
          await btn.click({ timeout: 800 });
          await sleep(500);
          break;
        }
      } catch {
        continue;
      }
    }
  } catch {
    // ignore
  }

  if (channel === "instagram") {
    await page
      .evaluate(() => {
        document.querySelectorAll('div[role="dialog"], div[role="presentation"]').forEach((d) => {
          const t = (d as HTMLElement).innerText || "";
          if (t.includes("Log In") || t.includes("Cookie") || t.includes("Cookies")) d.remove();
        });
        document.body.style.overflow = "auto";
        document.documentElement.style.overflow = "auto";
      })
      .catch((err) => logger.warn("Instagram modal cleanup note", { err: String(err) }));
    await sleep(500);
  }

  if (channel === "facebook") {
    await page
      .evaluate(() => {
        [
          'div[role="dialog"]',
          'div[aria-label="Log In"]',
          "#login_popup_cta_form",
          'div[id*="login_popup"]',
          'div[data-nosnippet="true"]',
        ].forEach((sel) => document.querySelectorAll(sel).forEach((el) => el.remove()));
        document.querySelectorAll("div").forEach((el) => {
          const st = window.getComputedStyle(el);
          if (st.position === "fixed" && Number(st.zIndex) > 100 && el.innerText && el.innerText.includes("Log In")) {
            el.remove();
          }
        });
        document.body.style.overflow = "auto";
        document.documentElement.style.overflow = "auto";
      })
      .catch((err) => logger.warn("Facebook modal cleanup note", { err: String(err) }));
    await sleep(1000);
  }
}

/** Max PNG size sent to Gemini as-is; larger captures are sent as high-quality JPEG. */
const MAX_PNG_FOR_AI_BYTES = 4 * 1024 * 1024;

/** Returns the element/page screenshot as PNG + the image variant sent to the AI. */
async function shoot(
  target: Page | Locator,
  opts: { fullPage?: boolean }
): Promise<{ png: Buffer; aiImage: Buffer }> {
  const extra = opts.fullPage ? { fullPage: true } : {};
  const png = await (target as Page).screenshot({ type: "png", ...extra });
  if (png.length <= MAX_PNG_FOR_AI_BYTES) return { png, aiImage: png };
  try {
    const aiImage = await (target as Page).screenshot({ type: "jpeg", quality: 85, ...extra });
    return { png, aiImage };
  } catch {
    return { png, aiImage: png };
  }
}

export async function captureChannel(
  browser: Browser,
  rawTarget: string,
  channel: UnifiedEngineChannel,
  signal?: AbortSignal,
  timeoutMs = 45_000
): Promise<CaptureResult> {
  const { url: normalized } = normalizeTarget(rawTarget, channel);
  const url = await validateSafeUrl(normalized);
  logger.info("Capturing channel", { channel, url });

  const context: BrowserContext = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    userAgent: USER_AGENT,
    deviceScaleFactor: 1,
    locale: "en-US",
    timezoneId: "America/New_York",
  });
  const onAbort = () => void context.close().catch(() => undefined);
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const page = await context.newPage();
    // Basic stealth (same fallback script the Python engine uses).
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
      Object.defineProperty(navigator, "languages", { get: () => ["en-US", "en"] });
      Object.defineProperty(navigator, "plugins", { get: () => [1, 2, 3, 4, 5] });
    });

    // SSRF guard for every sub-request, cached per host to avoid repeated DNS lookups.
    const hostVerdict = new Map<string, boolean>();
    await page.route("**/*", async (route) => {
      const reqUrl = route.request().url();
      if (!/^https?:/i.test(reqUrl)) return route.continue();
      let host = "";
      try {
        host = new URL(reqUrl).host;
      } catch {
        return route.abort("blockedbyclient");
      }
      let ok = hostVerdict.get(host);
      if (ok === undefined) {
        ok = await validateSafeUrl(reqUrl).then(() => true).catch(() => false);
        hostVerdict.set(host, ok);
      }
      return ok ? route.continue() : route.abort("blockedbyclient");
    });

    let metrics: ChannelMetrics = {
      channel,
      title_or_handle: "N/A",
      followers_or_reviews: "N/A",
      phone_number: "N/A",
      address: "N/A",
      bio_or_headline: "N/A",
    };

    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
      await sleep(2500);
      await validateSafeUrl(page.url());
      await dismissOverlays(page, channel);
      metrics = await extractMetrics(page, channel);

      if (channel === "gmb") {
        const gmb = await captureGmbPanel(page);
        if (gmb) return { ...gmb, url, metrics };
        logger.warn("GMB side panel not found; falling back to viewport/full page capture");
      }

      await smoothScroll(page, 2.5);
      const { png, aiImage } = await shoot(page, { fullPage: true });
      return { png, aiImage, url, metrics };
    } catch (err) {
      if (signal?.aborted) throw err;
      logger.warn("Full-page screenshot warning; taking viewport fallback", { channel, err: String(err) });
      const { png, aiImage } = await shoot(page, { fullPage: false });
      return { png, aiImage, url, metrics };
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
    await context.close().catch(() => undefined);
  }
}

async function captureGmbPanel(page: Page): Promise<{ png: Buffer; aiImage: Buffer } | null> {
  try {
    const expand = page
      .locator(
        'button[aria-label*="Expand side panel"], button[aria-label*="Open side panel"], button[jsaction*="pane.expand"]'
      )
      .first();
    if (await isVisible(expand, 1500)) {
      await expand.click();
      await sleep(2000);
    }
  } catch {
    // ignore
  }

  try {
    const firstPlace = page.locator('a[href*="/maps/place/"], div.Nv2pk a, div[role="feed"] a').first();
    if (await isVisible(firstPlace, 2000)) {
      await firstPlace.click();
      await sleep(3500);
    }
  } catch {
    // ignore
  }

  let panel: Locator | null = null;
  for (const sel of ['div[role="main"]', "div.m6QE2c", "#QA0b0"]) {
    const el = page.locator(sel).first();
    if (await isVisible(el, 1500)) {
      panel = el;
      break;
    }
  }
  if (!panel) return null;

  try {
    const scrollable = page.locator('div.m6QE2c[tabindex="-1"], div.m6QE2c, div[role="main"]').first();
    if (await isVisible(scrollable, 1000)) {
      for (let i = 0; i < 15; i++) {
        await scrollable.evaluate((el) => {
          el.scrollTop += 500;
        });
        await sleep(150);
      }
      const inner = await scrollable.evaluate((el) => el.scrollHeight);
      await page.setViewportSize({ width: 1920, height: Math.max(inner + 400, 3200) });
      await sleep(500);
      await scrollable.evaluate((el) => {
        el.scrollTop = 0;
      });
      await sleep(500);
    }
  } catch (err) {
    logger.warn("GMB panel scroll note", { err: String(err) });
  }

  try {
    await page.evaluate(() => {
      const sel = "div[role=\"main\"], div.m6QE2c, #QA0b0, div.bJ2h1e, div.e07Vkf, div.TI22kf, div.m6QE2c > div";
      document.querySelectorAll(sel).forEach((el) => {
        const s = (el as HTMLElement).style;
        s.setProperty("height", "auto", "important");
        s.setProperty("max-height", "none", "important");
        s.setProperty("overflow", "visible", "important");
        s.setProperty("position", "relative", "important");
      });
    });
    await sleep(1000);
  } catch (err) {
    logger.warn("GMB panel height expansion note", { err: String(err) });
  }

  return shoot(panel, {});
}
