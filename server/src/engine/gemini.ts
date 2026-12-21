/**
 * gemini.ts — one multimodal Gemini call that returns the raw 10-section audit JSON
 * (port of run_unified_multi_channel_audit's request half).
 */
import { GoogleGenAI } from "@google/genai";
import { logger } from "../config/logger.js";
import { UNIFIED_SYSTEM_PROMPT } from "./prompts.js";
import { robustJsonLoads } from "./jsonRepair.js";
import type { ChannelMetrics } from "./capture.js";
import type { WebsiteSeoData } from "./seo.js";

export interface GeminiSynthesisResult {
  data: Record<string, unknown>;
  model: string;
  tokensIn: number;
  tokensOut: number;
}

const KEY_REJECTED =
  "API Key Rejected by Google (403 Leaked/Invalid Key). Please enter a fresh, valid Gemini API Key from https://aistudio.google.com/app/apikey.";

const isKeyRejected = (msg: string) => /leaked|permission_denied|\b403\b|api key not valid/i.test(msg);
const isModelMissing = (msg: string) => /\b404\b|not found|not supported/i.test(msg);

/** Redacts API keys from any message that might be shown to users or logged. */
export function redactSecrets(msg: string): string {
  return msg.replace(/AIza[0-9A-Za-z_-]{20,}/g, "[redacted]");
}

export function buildMetricsBlock(metrics: Record<string, ChannelMetrics>): string {
  const entries = Object.entries(metrics);
  if (!entries.length) return "";
  let s = "\nVERIFIED DOM EXTRACTED CHANNEL METRICS (100% FACTUAL GROUND TRUTH):\n";
  for (const [ch, m] of entries) {
    s += `- ${ch.toUpperCase()}: Title/Handle: ${m.title_or_handle ?? "N/A"} | Social Proof/Reviews: ${m.followers_or_reviews ?? "N/A"} | Phone: ${m.phone_number ?? "N/A"} | Address: ${m.address ?? "N/A"}\n`;
  }
  return s;
}

export async function synthesizeUnifiedAudit(params: {
  apiKey: string;
  models: string[];
  seo: WebsiteSeoData;
  metrics: Record<string, ChannelMetrics>;
  /** channel -> compact image for the model */
  images: Record<string, { data: Buffer; mimeType: string }>;
  signal?: AbortSignal;
}): Promise<GeminiSynthesisResult> {
  const { apiKey, models, seo, metrics, images, signal } = params;
  const ai = new GoogleGenAI({ apiKey });

  const prompt = `${UNIFIED_SYSTEM_PROMPT}\n${buildMetricsBlock(metrics)}\nLive Website SEO Audit Crawl Data:\n${JSON.stringify(seo, null, 2)}`;

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  for (const [ch, img] of Object.entries(images)) {
    parts.push({ text: `\n--- SCREENSHOT ATTACHED FOR CHANNEL: ${ch.toUpperCase()} ---` });
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.data.toString("base64") } });
  }

  const config = { temperature: 0.1, topP: 0.95, maxOutputTokens: 16384, responseMimeType: "application/json" };
  const candidates = [...new Set(models.filter(Boolean))];
  let lastError: unknown = null;

  for (const model of candidates) {
    if (signal?.aborted) throw signal.reason ?? new Error("Aborted");
    for (const mode of ["vision", "text"] as const) {
      try {
        logger.info("Gemini unified synthesis attempt", { model, mode });
        const contents =
          mode === "vision"
            ? [{ role: "user", parts }]
            : [
                {
                  role: "user",
                  parts: [
                    {
                      text: `${prompt}\n\n(Note: Screenshot vision API fallback active; synthesize audit based on SEO crawl and verified DOM metrics)`,
                    },
                  ],
                },
              ];
        const response = await ai.models.generateContent({ model, contents, config });
        const text = response.text;
        if (text) {
          return {
            data: robustJsonLoads(text),
            model,
            tokensIn: response.usageMetadata?.promptTokenCount ?? 0,
            tokensOut: response.usageMetadata?.candidatesTokenCount ?? 0,
          };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.warn("Gemini model error", { model, mode, err: redactSecrets(msg).slice(0, 300) });
        if (isKeyRejected(msg)) throw new Error(KEY_REJECTED);
        lastError = err;
        if (isModelMissing(msg)) break; // retrying the same missing model in text mode is pointless
      }
    }
  }

  const detail = lastError instanceof Error ? lastError.message : String(lastError ?? "no response");
  throw new Error(`Unified Gemini Vision call failed: ${redactSecrets(detail).slice(0, 400)}`);
}
