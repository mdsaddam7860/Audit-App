/**
 * chromiumPath.ts — picks a Chromium/Chrome executable for Playwright.
 *
 * Order: PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH / CHROMIUM_PATH (only if the file exists),
 * then common Chrome/Edge/Chromium install locations, then undefined so Playwright uses
 * its own downloaded browser (`npx playwright install chromium`).
 */
import fs from "node:fs";
import { logger } from "../config/logger.js";

const CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  `${process.env.LOCALAPPDATA ?? ""}\\Google\\Chrome\\Application\\chrome.exe`,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

let cached: string | undefined | null = null;

export function resolveChromiumPath(): string | undefined {
  if (cached !== null) return cached;
  const configured = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROMIUM_PATH || "";
  if (configured) {
    if (fs.existsSync(configured)) return (cached = configured);
    logger.warn("Configured Chromium path does not exist; looking for another browser", { configured });
  }
  // With a bundled Playwright browser available, prefer it over guessing system paths.
  const found = CANDIDATES.find((p) => p && fs.existsSync(p));
  if (found) {
    logger.info("Using system browser for Playwright", { path: found });
    return (cached = found);
  }
  return (cached = undefined);
}
