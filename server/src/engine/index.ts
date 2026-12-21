/**
 * engine/index.ts — in-process Unified 4-Channel audit engine.
 * Replaces the Python FastAPI sidecar: same steps, same report JSON.
 *
 *   1. SEO crawl (website)            4. Facebook capture
 *   2. Website capture                5. GMB side-panel capture
 *   3. Instagram capture              6. One Gemini synthesis call
 *
 * PDF rendering stays in the Express orchestrator (branded template).
 */
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { UNIFIED_ENGINE_CHANNELS, type UnifiedEngineChannel } from "../lib/channelTargets.js";
import type { EngineProgress, UnifiedAuditReportJson } from "../auditors/unifiedEngineClient.js";
import { captureChannel, launchAuditBrowser, type ChannelMetrics } from "./capture.js";
import { analyzeWebsiteSeo, type WebsiteSeoData } from "./seo.js";
import { synthesizeUnifiedAudit } from "./gemini.js";
import { buildUnifiedReport } from "./report.js";

export interface NativeEngineParams {
  targets: Partial<Record<UnifiedEngineChannel, string>>;
  apiKey: string;
  /** Preferred Gemini model; fallbacks are appended automatically. */
  model?: string;
  businessNameHint?: string;
  signal?: AbortSignal;
  onProgress?: (p: EngineProgress) => void | Promise<void>;
}

export interface NativeEngineResult {
  report: UnifiedAuditReportJson;
  screenshots: Partial<Record<UnifiedEngineChannel, Buffer>>;
  tokensIn: number;
  tokensOut: number;
  model: string;
}

const EMPTY_SEO = (): WebsiteSeoData => ({
  url: "",
  technical: {
    is_https: false,
    status_code: 0,
    response_time_ms: 0,
    has_viewport: false,
    canonical_url: null,
    has_robots_txt: false,
    has_sitemap: false,
    schema_types: [],
  },
  on_page: {
    title_text: "N/A",
    title_length: 0,
    meta_description: "N/A",
    description_length: 0,
    h1_count: 0,
    h1_texts: [],
    h2_count: 0,
    h3_count: 0,
    total_images: 0,
    images_missing_alt: 0,
    og_title: null,
    og_image: null,
  },
  nap: { domain: "", found_phones: [], found_emails: [], found_addresses: [], social_links: {} },
});

const STEPS: Record<UnifiedEngineChannel, { step: number; percent: number; message: string }> = {
  website: { step: 2, percent: 25, message: "Crawling Website Technical & On-Page SEO + Capturing Screenshot..." },
  instagram: { step: 3, percent: 45, message: "Capturing Instagram Profile & Visual Grid..." },
  facebook: { step: 4, percent: 65, message: "Capturing Facebook Page (Dismissing Auth Popups)..." },
  gmb: { step: 5, percent: 80, message: "Capturing Full-Length GMB Side Panel Container..." },
};

export async function runNativeUnifiedEngine(params: NativeEngineParams): Promise<NativeEngineResult> {
  const { targets, apiKey, signal } = params;
  const emit = async (p: EngineProgress) => {
    await params.onProgress?.(p);
  };
  const throwIfAborted = () => {
    if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error("Audit aborted");
  };

  if (!apiKey) throw new Error("Gemini API Key is required.");
  if (!UNIFIED_ENGINE_CHANNELS.some((c) => targets[c])) {
    throw new Error("At least one channel target must be provided.");
  }

  await emit({ step: 1, message: "Initializing Unified 4-Channel Multi-Audit Engine...", percent: 10 });

  const screenshots: Partial<Record<UnifiedEngineChannel, Buffer>> = {};
  const images: Record<string, { data: Buffer; mimeType: string }> = {};
  const metrics: Record<string, ChannelMetrics> = {};
  const failures: string[] = [];
  let seo: WebsiteSeoData = EMPTY_SEO();

  const browser = await launchAuditBrowser();
  const onAbort = () => void browser.close().catch(() => undefined);
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    for (const channel of UNIFIED_ENGINE_CHANNELS) {
      const target = targets[channel];
      if (!target) continue;
      throwIfAborted();
      await emit(STEPS[channel]);

      try {
        if (channel === "website") {
          seo = await analyzeWebsiteSeo(target, signal);
        }
        const cap = await captureChannel(browser, target, channel, signal);
        screenshots[channel] = cap.png;
        images[channel] = { data: cap.aiImage, mimeType: cap.aiImage === cap.png ? "image/png" : "image/jpeg" };
        metrics[channel] = cap.metrics;
      } catch (err) {
        throwIfAborted();
        // One failing channel must not sink the whole audit; the model still gets the others.
        const msg = err instanceof Error ? err.message : String(err);
        failures.push(`${channel}: ${msg}`);
        logger.warn("Channel capture failed; continuing with remaining channels", { channel, err: msg });
      }
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
    await browser.close().catch(() => undefined);
  }

  throwIfAborted();
  if (!Object.keys(images).length && !targets.website) {
    throw new Error(`Could not capture any channel. ${failures.join(" | ").slice(0, 400)}`);
  }

  await emit({ step: 6, message: "Synthesizing 10-Section Unified Audit & Funnel Alignment...", percent: 90 });

  const models = [env.UNIFIED_ENGINE_MODEL, params.model ?? "", env.GEMINI_MODEL, "gemini-2.5-flash", "gemini-flash-latest"];
  const synth = await synthesizeUnifiedAudit({ apiKey, models, seo, metrics, images, signal });

  const report = buildUnifiedReport({ data: synth.data, seo, metrics, businessNameHint: params.businessNameHint });
  if (failures.length) {
    report.scope_and_methodology += ` Note: some channels could not be captured (${failures
      .map((f) => f.split(":")[0])
      .join(", ")}); their sections are based on limited data.`;
  }

  await emit({ step: 8, message: "Unified Audit Complete!", percent: 100 });
  return { report, screenshots, tokensIn: synth.tokensIn, tokensOut: synth.tokensOut, model: synth.model };
}
