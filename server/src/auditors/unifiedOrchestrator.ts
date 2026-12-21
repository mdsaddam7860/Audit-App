/**
 * unifiedOrchestrator.ts — Runs an audit through the Unified 4-Channel engine
 * sidecar and persists its artifacts (10-section PDF + channel screenshots)
 * into private object storage.
 *
 * The returned `resultJson` is the sidecar's full UnifiedAuditReport plus a few
 * server-side fields (see `UnifiedResultJson`) so that sharing, checklists and
 * notifications keep working for unified audits.
 */

import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { getPrivateObjectBuffer, uploadPrivateObject } from "../lib/storage.js";
import { loadBranding } from "../lib/settings.js";
import { generateUnifiedPdfBuffer } from "./unifiedPdf.js";
import { publishAuditEvent } from "../events/auditEvents.js";
import {
  UNIFIED_ENGINE_CHANNELS,
  type UnifiedEngineChannel,
} from "../lib/channelTargets.js";
import type { AuditChannel } from "./geminiAuditor.js";
import type { AiConfig } from "./aiAuditor.js";
import { runNativeUnifiedEngine } from "../engine/index.js";
import { resolveEngineMode } from "../engine/mode.js";
import {
  fetchEngineArtifact,
  fetchEnginePdf,
  isSafeEnginePdfFilename,
  runUnifiedEngine,
  type UnifiedAuditReportJson,
} from "./unifiedEngineClient.js";

export interface AuditRunOutcome {
  overallScore: number;
  resultJson: Record<string, unknown>;
  pdfKey: string | null;
  screenshotKeys: string[];
  geminiTokensIn: number;
  geminiTokensOut: number;
  estimatedCostUsd: number;
  durationMs: number;
  businessName?: string;
}

export interface DerivedRecommendation {
  channel: string;
  title: string;
  description: string;
}

export type UnifiedResultJson = UnifiedAuditReportJson & {
  engine: "unified-4-channel";
  engine_runtime?: "native" | "sidecar";
  report_version: 2;
  summary: string;
  recommendations: DerivedRecommendation[];
  skipped_channels: string[];
  pdf_download_url: string;
};

const STEP_TO_CHANNEL: Record<number, UnifiedEngineChannel> = {
  2: "website",
  3: "instagram",
  4: "facebook",
  5: "gmb",
};

function stepToAuditStep(step: number): "queued" | "screenshot" | "ai_analysis" | "scoring" | "done" {
  if (step <= 1) return "queued";
  if (step <= 5) return "screenshot";
  if (step === 6) return "ai_analysis";
  if (step === 7) return "scoring";
  return "done";
}

function clampScore100(presenceScore: number): number {
  const n = Number(presenceScore);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n * 10)));
}

export function deriveRecommendations(report: UnifiedAuditReportJson): DerivedRecommendation[] {
  const out: DerivedRecommendation[] = [];
  for (const issue of report.priority_issues ?? []) {
    const title = (issue.action_item || issue.issue_description || "").trim();
    if (!title) continue;
    out.push({
      channel: (issue.channel || "general").toLowerCase(),
      title: title.slice(0, 200),
      description: (issue.issue_description || "").trim(),
    });
    if (out.length >= 25) return out;
  }
  if (!out.length) {
    for (const item of report.roadmap?.this_week ?? []) {
      const title = String(item ?? "").trim();
      if (title) out.push({ channel: "general", title: title.slice(0, 200), description: "" });
    }
  }
  return out.slice(0, 25);
}

export async function runUnifiedAuditViaEngine(params: {
  auditId: string;
  inputs: Partial<Record<AuditChannel, string>>;
  aiConfig: AiConfig;
  signal?: AbortSignal;
}): Promise<AuditRunOutcome> {
  const { auditId, inputs, aiConfig, signal } = params;
  const started = Date.now();

  const targets: Partial<Record<UnifiedEngineChannel, string>> = {};
  for (const ch of UNIFIED_ENGINE_CHANNELS) {
    const v = inputs[ch];
    if (typeof v === "string" && v.trim()) targets[ch] = v.trim();
  }
  const skipped = (Object.keys(inputs) as AuditChannel[]).filter(
    (ch) => !(UNIFIED_ENGINE_CHANNELS as readonly string[]).includes(ch) && Boolean(inputs[ch]?.trim())
  );

  if (!Object.keys(targets).length) {
    throw new Error(
      "The Unified engine audits Website, Instagram, Facebook and Google Business Profile. " +
        "Provide at least one of those channels."
    );
  }
  if (skipped.length) {
    logger.warn("Channels not supported by unified engine were skipped", { auditId, skipped });
  }
  if (aiConfig.provider !== "gemini") {
    logger.warn("Unified engine always uses Gemini; ignoring requested provider", {
      auditId,
      requested: aiConfig.provider,
    });
  }

  const apiKey =
    aiConfig.provider === "gemini" && aiConfig.apiKey?.trim() ? aiConfig.apiKey.trim() : env.GEMINI_API_KEY;

  await publishAuditEvent(auditId, {
    type: "channel_progress",
    step: "queued",
    percent: 5,
    message: "Dispatching to Unified 4-Channel audit engine...",
  });

  const mode = resolveEngineMode() === "sidecar" ? "sidecar" : "native";
  let lastPercent = 5;
  const onProgress = async (p: { step: number; message: string; percent: number }) => {
    const mapped = Math.max(lastPercent, Math.min(88, Math.round(5 + (p.percent / 100) * 83)));
    lastPercent = mapped;
    await publishAuditEvent(auditId, {
      type: "channel_progress",
      channel: STEP_TO_CHANNEL[p.step],
      step: stepToAuditStep(p.step),
      percent: mapped,
      message: p.message,
    }).catch((err) => logger.warn("Failed to publish progress event", { auditId, err: String(err) }));
  };

  let report: UnifiedAuditReportJson;
  const shotBuffers: Record<string, { buffer: Buffer; contentType: string }> = {};
  let tokensIn = 0;
  let tokensOut = 0;
  let costUsd = env.UNIFIED_ENGINE_FLAT_COST_USD;

  if (mode === "native") {
    const native = await runNativeUnifiedEngine({
      targets,
      apiKey,
      model: aiConfig.provider === "gemini" ? aiConfig.model : undefined,
      signal,
      onProgress,
    });
    report = native.report;
    for (const [ch, buf] of Object.entries(native.screenshots)) {
      if (buf) shotBuffers[ch] = { buffer: buf, contentType: "image/png" };
    }
    tokensIn = native.tokensIn;
    tokensOut = native.tokensOut;
    costUsd =
      (tokensIn / 1_000_000) * env.GEMINI_INPUT_COST_PER_1M_USD +
      (tokensOut / 1_000_000) * env.GEMINI_OUTPUT_COST_PER_1M_USD;
  } else {
    report = await runUnifiedEngine({ targets, apiKey, signal, onProgress });
    for (const [rawCh, enginePath] of Object.entries(report.screenshot_web_urls ?? {})) {
      try {
        shotBuffers[rawCh] = await fetchEngineArtifact(enginePath, signal);
      } catch (err) {
        logger.warn("Could not fetch unified engine screenshot", { auditId, channel: rawCh, err: String(err) });
      }
    }
  }

  await publishAuditEvent(auditId, {
    type: "channel_progress",
    step: "scoring",
    percent: 90,
    message: "Saving 10-section PDF report and screenshots...",
  });

  // ---- Persist screenshots -------------------------------------------------
  const screenshotKeys: string[] = [];
  const shotUrls: Record<string, string> = {};
  const shotDataUris: Record<string, string> = {};
  for (const [rawCh, { buffer, contentType }] of Object.entries(shotBuffers)) {
    if (!(UNIFIED_ENGINE_CHANNELS as readonly string[]).includes(rawCh)) continue;
    try {
      const key = `audits/${auditId}/${rawCh}.png`;
      await uploadPrivateObject(key, buffer, contentType.startsWith("image/") ? contentType : "image/png");
      screenshotKeys.push(key);
      shotDataUris[rawCh] = `data:${contentType.startsWith("image/") ? contentType : "image/png"};base64,${buffer.toString("base64")}`;
      shotUrls[rawCh] = `/api/audits/${auditId}/screenshots/${rawCh}.png`;
    } catch (err) {
      logger.warn("Could not persist unified engine screenshot", { auditId, channel: rawCh, err: String(err) });
    }
  }

  // ---- Persist PDF ---------------------------------------------------------
  // Preferred: render the branded 10-section PDF here (consistent design, uses
  // the admin white-label settings). Fallback: the PDF produced by the sidecar.
  let pdfKey: string | null = null;
  const overallScore = clampScore100(report.scorecard?.overall_presence_score);
  try {
    const pdf = await generateUnifiedPdfBuffer({
      report,
      branding: await loadBranding(),
      screenshots: shotDataUris,
      overallScore100: overallScore,
      auditId,
    });
    pdfKey = `audits/${auditId}/report.pdf`;
    await uploadPrivateObject(pdfKey, pdf, "application/pdf");
  } catch (err) {
    pdfKey = null;
    logger.warn("Local PDF render failed; trying sidecar PDF", { auditId, err: String(err) });
    if (mode === "sidecar" && isSafeEnginePdfFilename(report.pdf_filename)) {
      try {
        const pdf = await fetchEnginePdf(report.pdf_filename, signal);
        pdfKey = `audits/${auditId}/report.pdf`;
        await uploadPrivateObject(pdfKey, pdf, "application/pdf");
      } catch (err2) {
        pdfKey = null;
        logger.error("Could not persist any PDF for unified audit", { auditId, err: String(err2) });
      }
    }
  }

  // ---- Normalise report for storage ---------------------------------------
  const channelFindings: UnifiedAuditReportJson["channel_findings"] = {};
  for (const [key, audit] of Object.entries(report.channel_findings ?? {})) {
    channelFindings[key] = { ...audit, screenshot_url: shotUrls[key] ?? audit.screenshot_url ?? null };
  }

  const summary =
    report.executive_summary?.health_snapshot?.trim() ||
    report.executive_summary?.bottom_line_verdict?.trim() ||
    "";

  const resultJson: UnifiedResultJson = {
    ...report,
    channel_findings: channelFindings,
    screenshot_web_urls: shotUrls,
    engine: "unified-4-channel",
    engine_runtime: mode,
    report_version: 2,
    summary,
    recommendations: deriveRecommendations(report),
    skipped_channels: skipped,
    pdf_download_url: `/api/audits/${auditId}/pdf`,
  };

  for (const [key, audit] of Object.entries(channelFindings)) {
    await publishAuditEvent(auditId, {
      type: "channel_done",
      channel: key,
      step: "done",
      percent: 95,
      message: `${audit.channel_name || key}: ${audit.status}`,
    }).catch(() => undefined);
  }

  return {
    overallScore,
    resultJson: resultJson as unknown as Record<string, unknown>,
    pdfKey,
    screenshotKeys,
    geminiTokensIn: tokensIn,
    geminiTokensOut: tokensOut,
    estimatedCostUsd: costUsd,
    durationMs: Date.now() - started,
    businessName: report.business_name?.trim() || undefined,
  };
}


/**
 * Re-renders the branded PDF from a stored unified result (used when an audit has
 * no stored PDF, or after branding changes). Screenshots are read back from storage.
 */
export async function renderPdfFromStoredResult(params: {
  auditId: string;
  resultJson: unknown;
  overallScore?: number | null;
}): Promise<Buffer | null> {
  const r = params.resultJson as UnifiedAuditReportJson | null;
  if (!r || typeof r !== "object" || !r.executive_summary || !r.scorecard) return null;
  const screenshots: Record<string, string> = {};
  for (const ch of UNIFIED_ENGINE_CHANNELS) {
    try {
      const { buffer } = await getPrivateObjectBuffer(`audits/${params.auditId}/${ch}.png`);
      screenshots[ch] = `data:image/png;base64,${buffer.toString("base64")}`;
    } catch {
      // channel had no screenshot
    }
  }
  return generateUnifiedPdfBuffer({
    report: r,
    branding: await loadBranding(),
    screenshots,
    overallScore100: params.overallScore ?? undefined,
    auditId: params.auditId,
  });
}
