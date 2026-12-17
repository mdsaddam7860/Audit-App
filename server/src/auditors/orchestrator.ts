import { redis } from "../config/redis.js";
import { logger } from "../config/logger.js";
import { uploadPrivateObject } from "../lib/storage.js";
import { estimateGeminiCostUsd } from "../lib/cost.js";
import { capturePageSafely } from "./screenshotEngine.js";
import { analyzeSeo } from "./seoAnalyzer.js";
import type { AuditChannel, ChannelAuditResult } from "./geminiAuditor.js";
import { auditChannelWithAI, type AiConfig } from "./aiAuditor.js";
import { generateAuditPdf } from "./pdfGenerator.js";

function normalizeChannelUrl(channel: string, raw: string): string {
  const val = raw.trim();
  if (val.startsWith("http://") || val.startsWith("https://")) return val;
  const handle = val.replace(/^@/, "").replace(/^\/+|\/+$/g, "");
  if (channel === "website") return `https://${val}`;
  if (channel === "instagram") return `https://www.instagram.com/${handle}/`;
  if (channel === "facebook") return `https://www.facebook.com/${handle}/`;
  if (channel === "gmb") return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(handle)}`;
  if (channel === "youtube") return `https://www.youtube.com/@${handle}`;
  if (channel === "linkedin") return `https://www.linkedin.com/company/${handle}/`;
  return `https://${val}`;
}

async function publishProgress(auditId: string, percent: number, message: string, status = "RUNNING") {
  await redis.publish(
    `audit:progress:${auditId}`,
    JSON.stringify({ auditId, percent, message, status })
  );
}

export async function runAuditOrchestrator(
  auditId: string,
  inputs: Partial<Record<AuditChannel, string>>,
  aiConfig: AiConfig
) {
  const started = Date.now();
  const entries = (Object.entries(inputs) as Array<[AuditChannel, string | undefined]>).filter(
    ([, v]) => Boolean(v && v.trim())
  );

  if (!entries.length) throw new Error("At least one channel input is required");

  await publishProgress(auditId, 5, "Validating targets and initializing audit...");

  const channels: ChannelAuditResult[] = [];
  const screenshotKeys: string[] = [];
  let totalIn = 0;
  let totalOut = 0;

  const span = Math.floor(75 / entries.length);
  let pct = 10;

  for (const [channel, rawTarget] of entries) {
    const target = normalizeChannelUrl(channel, rawTarget!);
    await publishProgress(auditId, pct, `Capturing & analyzing ${channel.toUpperCase()} (${target})...`);

    try {
      const { screenshot, html, extraMetrics } = await capturePageSafely(target, channel);
      const ssKey = `audits/${auditId}/${channel}.png`;
      await uploadPrivateObject(ssKey, screenshot, "image/png");
      screenshotKeys.push(ssKey);

      const metrics =
        channel === "website"
          ? analyzeSeo(html, target)
          : { target, ...(extraMetrics || {}) };

      const { result, tokensIn, tokensOut } = await auditChannelWithAI({
        channel,
        target,
        screenshot,
        metrics,
        aiConfig,
      });

      result.screenshotKey = ssKey;
      channels.push(result);
      totalIn += tokensIn;
      totalOut += tokensOut;
    } catch (err) {
      logger.warn("Channel partial failure", { auditId, channel, err: String(err) });
      channels.push({
        channel,
        target,
        status: "UNAVAILABLE",
        errorReason: err instanceof Error ? err.message : String(err),
        summary: "",
        findings: [],
        metrics: {},
      });
    }
    pct += span;
  }

  const validScores = channels.filter((c) => c.status === "OK" && typeof c.score === "number").map((c) => c.score!);
  const overallScore = validScores.length
    ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length)
    : 0;

  const executiveSummary = `Completed audit across ${channels.length} channel(s). ${validScores.length} succeeded with an average score of ${overallScore}/100.`;

  await publishProgress(auditId, 90, "Generating executive PDF report...");
  const pdfBuffer = await generateAuditPdf({ auditId, overallScore, executiveSummary, channels });
  const pdfKey = `audits/${auditId}/report.pdf`;
  await uploadPrivateObject(pdfKey, pdfBuffer, "application/pdf");

  const durationMs = Date.now() - started;
  const estimatedCostUsd = estimateGeminiCostUsd(totalIn, totalOut);

  await publishProgress(auditId, 100, "Audit complete!", "DONE");

  return {
    auditId,
    status: "DONE" as const,
    overallScore,
    executiveSummary,
    channels,
    pdfKey,
    screenshotKeys,
    geminiTokensIn: totalIn,
    geminiTokensOut: totalOut,
    estimatedCostUsd,
    durationMs,
  };
}
