/**
 * unifiedEngineClient.ts — HTTP client for the Unified 4-Channel audit engine
 * (Python FastAPI + Playwright + Gemini sidecar).
 *
 * Primary transport:  POST {base}/api/audit/unified/stream   (Server-Sent Events)
 * Fallback transport: POST {base}/api/audit/unified/run      (single JSON response)
 *
 * The fallback is only used when the stream endpoint answers 404/405, so the
 * same client works against sidecars that expose just one of the two routes.
 */

import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { UNIFIED_ENGINE_CHANNELS, type UnifiedEngineChannel } from "../lib/channelTargets.js";

// ---------------------------------------------------------------------------
// Report types (mirror sidecar models.py → UnifiedAuditReport)
// ---------------------------------------------------------------------------

export type AuditStatusLabel = "Pass" | "Warning" | "Fail";

export interface UnifiedChannelAudit {
  channel_name: string;
  title_or_handle: string;
  followers_or_reviews: string;
  status: AuditStatusLabel;
  headline_or_bio: string;
  findings: string[];
  recommendations: string[];
  screenshot_url?: string | null;
}

export interface UnifiedConsistencyRow {
  metric: string;
  gmb: string;
  instagram: string;
  facebook: string;
  website: string;
}

export interface UnifiedSubSection {
  title: string;
  status: AuditStatusLabel;
  findings: string[];
  recommendations: string[];
}

export interface UnifiedEnquiryLeakCard {
  problem: string;
  impact: string;
  recommendation: string;
  result: string;
}

export interface UnifiedPriorityIssue {
  channel: string;
  severity: "Critical" | "High" | "Medium" | "Low";
  issue_description: string;
  business_impact: string;
  action_item: string;
}

export interface UnifiedAuditReportJson {
  report_title: string;
  business_name: string;
  timestamp: string;
  executive_summary: {
    health_snapshot: string;
    top_5_issues: string[];
    bottom_line_verdict: string;
  };
  scope_and_methodology: string;
  channel_findings: Record<string, UnifiedChannelAudit>;
  consistency_table: UnifiedConsistencyRow[];
  website_deep_dive: {
    technical_seo: UnifiedSubSection;
    on_page_seo: UnifiedSubSection;
    off_page_seo: UnifiedSubSection;
    ux_conversion: UnifiedSubSection;
    security_maintenance: UnifiedSubSection;
  };
  enquiry_leakage: {
    subtitle: string;
    funnel_stages: string[];
    caption: string;
    cards: UnifiedEnquiryLeakCard[];
  };
  funnel_consistency: {
    social_links_land_on_live_site: string;
    phone_number_match: string;
    offer_messaging_consistency: string;
    conversion_pathway_alignment: string;
  };
  priority_issues: UnifiedPriorityIssue[];
  scorecard: {
    gmb_score: number;
    instagram_score: number;
    facebook_score: number;
    website_score: number;
    overall_presence_score: number;
  };
  roadmap: {
    this_week: string[];
    two_weeks: string[];
    thirty_days: string[];
    ongoing: string[];
  };
  closing_note: string;
  screenshot_web_urls: Record<string, string>;
  // Added by the sidecar server wrapper:
  pdf_filename?: string;
  pdf_download_url?: string;
}

export interface EngineProgress {
  step: number;
  message: string;
  percent: number;
}

// ---------------------------------------------------------------------------
// Config helpers
// ---------------------------------------------------------------------------

const ENGINE_SUFFIX_RE = /\/api\/audit\/unified\/(?:stream|run)\/?$/i;

export function getUnifiedEngineBaseUrl(): string {
  return env.UNIFIED_ENGINE_URL.replace(ENGINE_SUFFIX_RE, "").replace(/\/+$/, "");
}

export function isUnifiedEngineConfigured(): boolean {
  return getUnifiedEngineBaseUrl().length > 0;
}

const SAFE_PDF_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,200}\.pdf$/;

export function isSafeEnginePdfFilename(name: unknown): name is string {
  return typeof name === "string" && SAFE_PDF_NAME_RE.test(name);
}

// ---------------------------------------------------------------------------
// SSE parsing
// ---------------------------------------------------------------------------

interface SseMessage {
  event: string;
  data: unknown;
}

function parseSseBlock(block: string): SseMessage | null {
  let event = "message";
  const dataLines: string[] = [];
  for (const rawLine of block.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (!line || line.startsWith(":")) continue;
    const idx = line.indexOf(":");
    const field = idx === -1 ? line : line.slice(0, idx);
    let value = idx === -1 ? "" : line.slice(idx + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") dataLines.push(value);
  }
  if (!dataLines.length) return null;
  const joined = dataLines.join("\n");
  try {
    return { event, data: JSON.parse(joined) };
  } catch {
    return { event, data: joined };
  }
}

async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseMessage> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, "\n");
      let idx: number;
      while ((idx = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const msg = parseSseBlock(block);
        if (msg) yield msg;
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      const msg = parseSseBlock(buffer.replace(/\r\n/g, "\n"));
      if (msg) yield msg;
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}

// ---------------------------------------------------------------------------
// Abort helper (portable replacement for AbortSignal.any + timeout)
// ---------------------------------------------------------------------------

function linkedAbort(parent: AbortSignal | undefined, timeoutMs: number) {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort(parent?.reason ?? new Error("Aborted"));
  if (parent) {
    if (parent.aborted) onParentAbort();
    else parent.addEventListener("abort", onParentAbort, { once: true });
  }
  const timer = setTimeout(
    () => controller.abort(new Error(`Unified engine timed out after ${Math.round(timeoutMs / 1000)}s`)),
    timeoutMs
  );
  return {
    signal: controller.signal,
    dispose: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", onParentAbort);
    },
  };
}

function abortReason(signal: AbortSignal): Error {
  const r = signal.reason;
  return r instanceof Error ? r : new Error(typeof r === "string" ? r : "Unified engine request aborted");
}

// ---------------------------------------------------------------------------
// Report validation
// ---------------------------------------------------------------------------

function assertUnifiedReport(report: unknown): UnifiedAuditReportJson {
  if (!report || typeof report !== "object") {
    throw new Error("Unified engine returned an empty report.");
  }
  const r = report as Record<string, unknown>;
  const required = ["executive_summary", "scorecard", "channel_findings", "roadmap"] as const;
  const missing = required.filter((k) => !r[k] || typeof r[k] !== "object");
  if (missing.length) {
    throw new Error(`Unified engine report is missing sections: ${missing.join(", ")}`);
  }
  return report as UnifiedAuditReportJson;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface RunEngineParams {
  targets: Partial<Record<UnifiedEngineChannel, string>>;
  apiKey?: string;
  signal?: AbortSignal;
  onProgress?: (p: EngineProgress) => void | Promise<void>;
}

function buildRequestBody(params: RunEngineParams): string {
  const body: Record<string, string> = { gemini_api_key: params.apiKey?.trim() ?? "" };
  for (const ch of UNIFIED_ENGINE_CHANNELS) body[ch] = params.targets[ch] ?? "";
  return JSON.stringify(body);
}

async function readEngineError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(text) as { error?: string; detail?: unknown; message?: string };
    if (parsed.error) return parsed.error;
    if (parsed.message) return parsed.message;
    if (parsed.detail) return typeof parsed.detail === "string" ? parsed.detail : JSON.stringify(parsed.detail);
  } catch {
    // not JSON
  }
  return text.slice(0, 300) || res.statusText;
}

async function runViaRunEndpoint(
  base: string,
  params: RunEngineParams,
  signal: AbortSignal
): Promise<UnifiedAuditReportJson> {
  const res = await fetch(`${base}/api/audit/unified/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: buildRequestBody(params),
    signal,
  });
  if (!res.ok) {
    throw new Error(`Unified engine /run failed (HTTP ${res.status}): ${await readEngineError(res)}`);
  }
  const json = (await res.json()) as { report?: unknown } & Record<string, unknown>;
  return assertUnifiedReport(json.report ?? json);
}

/**
 * Runs a unified audit on the sidecar and resolves with the full report JSON.
 * Progress events are forwarded to `onProgress` while the audit is running.
 */
function describeFetchError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = (err as Error & { cause?: { code?: string; message?: string } }).cause;
  const code = cause?.code ? ` [${cause.code}]` : "";
  const detail = cause?.message && cause.message !== err.message ? ` - ${cause.message}` : "";
  const hints: Record<string, string> = {
    ENOTFOUND: " (DNS: hostname does not resolve)",
    ECONNREFUSED: " (nothing is listening on that host/port)",
    ETIMEDOUT: " (connection timed out: firewall or wrong IP/port)",
    CERT_HAS_EXPIRED: " (TLS certificate expired)",
    DEPTH_ZERO_SELF_SIGNED_CERT: " (self-signed TLS certificate)",
    SELF_SIGNED_CERT_IN_CHAIN: " (self-signed TLS certificate)",
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: " (TLS certificate chain not trusted)",
  };
  return `${err.message}${code}${detail}${cause?.code ? hints[cause.code] ?? "" : ""}`;
}

export async function runUnifiedEngine(params: RunEngineParams): Promise<UnifiedAuditReportJson> {
  const base = getUnifiedEngineBaseUrl();
  if (!base) throw new Error("UNIFIED_ENGINE_URL is not configured.");

  const { signal, dispose } = linkedAbort(params.signal, env.UNIFIED_ENGINE_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await fetch(`${base}/api/audit/unified/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: buildRequestBody(params),
        signal,
      });
    } catch (err) {
      if (signal.aborted) throw abortReason(signal);
      throw new Error(
        `Unified engine unreachable at ${base}: ${describeFetchError(err)}`
      );
    }

    if (res.status === 404 || res.status === 405) {
      logger.warn("Unified engine stream endpoint unavailable; falling back to /run", { status: res.status });
      await res.body?.cancel().catch(() => undefined);
      return await runViaRunEndpoint(base, params, signal);
    }

    if (!res.ok) {
      throw new Error(`Unified engine request failed (HTTP ${res.status}): ${await readEngineError(res)}`);
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("text/event-stream") || !res.body) {
      // Engine answered with plain JSON instead of SSE.
      const json = (await res.json()) as { report?: unknown } & Record<string, unknown>;
      return assertUnifiedReport(json.report ?? json);
    }

    let report: UnifiedAuditReportJson | null = null;
    try {
      for await (const msg of readSse(res.body)) {
        const data = (msg.data ?? {}) as Record<string, unknown>;
        if (msg.event === "progress") {
          await params.onProgress?.({
            step: Number(data.step ?? 0),
            message: String(data.message ?? ""),
            percent: Number(data.percent ?? 0),
          });
        } else if (msg.event === "result") {
          report = assertUnifiedReport(data.report);
        } else if (msg.event === "error") {
          throw new Error(String(data.message ?? "Unified engine reported an error."));
        }
      }
    } catch (err) {
      if (signal.aborted) throw abortReason(signal);
      throw err;
    }

    if (!report) {
      throw new Error("Unified engine stream ended without delivering a report.");
    }
    return report;
  } finally {
    dispose();
  }
}

function assertEnginePath(base: string, path: string): URL {
  const url = new URL(path, `${base}/`);
  if (url.origin !== new URL(base).origin) {
    throw new Error("Refusing to fetch an artifact outside the configured unified engine origin.");
  }
  return url;
}

async function fetchWithRetry(url: URL, attempts: number, signal?: AbortSignal): Promise<Response> {
  let lastErr: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, { signal });
      if (res.ok) return res;
      lastErr = new Error(`HTTP ${res.status} ${res.statusText}`);
      if (res.status === 404) break;
    } catch (err) {
      lastErr = err;
    }
    if (signal?.aborted) break;
    if (i < attempts) await new Promise((r) => setTimeout(r, 750 * i));
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Downloads a binary artifact (screenshot / PDF) from the engine, relative to its base URL. */
export async function fetchEngineArtifact(
  path: string,
  signal?: AbortSignal
): Promise<{ buffer: Buffer; contentType: string }> {
  const base = getUnifiedEngineBaseUrl();
  if (!base) throw new Error("UNIFIED_ENGINE_URL is not configured.");
  const url = assertEnginePath(base, path);
  const res = await fetchWithRetry(url, 3, signal);
  return {
    buffer: Buffer.from(await res.arrayBuffer()),
    contentType: res.headers.get("content-type") ?? "application/octet-stream",
  };
}

/** Downloads a rendered 10-section PDF from the engine by filename. */
export async function fetchEnginePdf(filename: string, signal?: AbortSignal): Promise<Buffer> {
  if (!isSafeEnginePdfFilename(filename)) {
    throw new Error("Invalid PDF filename reported by unified engine.");
  }
  const { buffer } = await fetchEngineArtifact(
    `/api/reports/download-pdf/${encodeURIComponent(filename)}`,
    signal
  );
  if (buffer.length < 5 || buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new Error("Unified engine returned a file that is not a valid PDF.");
  }
  return buffer;
}
