import type { AuditChannel } from "../auditors/geminiAuditor.js";

export const ALL_CHANNELS: readonly AuditChannel[] = [
  "website",
  "instagram",
  "facebook",
  "gmb",
  "youtube",
  "linkedin",
] as const;

/**
 * Channels understood by the Unified 4-Channel engine (Python sidecar).
 * youtube / linkedin are only supported by the legacy in-process orchestrator.
 */
export const UNIFIED_ENGINE_CHANNELS = ["website", "instagram", "facebook", "gmb"] as const;
export type UnifiedEngineChannel = (typeof UNIFIED_ENGINE_CHANNELS)[number];

function readString(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

/**
 * Pulls channel targets out of an Audit.inputs-style object.
 * Accepts channel keys at the top level and/or nested under `defaultTargets`
 * (used by scheduled client audits). Top-level keys win. Unknown keys such as
 * businessName / clientId / competitors are ignored.
 */
export function extractChannelTargets(inputs: unknown): Partial<Record<AuditChannel, string>> {
  const out: Partial<Record<AuditChannel, string>> = {};
  if (!inputs || typeof inputs !== "object") return out;
  const obj = inputs as Record<string, unknown>;

  for (const ch of ALL_CHANNELS) {
    const v = readString(obj[ch]);
    if (v) out[ch] = v;
  }

  const nested = obj.defaultTargets;
  if (nested && typeof nested === "object") {
    const nestedObj = nested as Record<string, unknown>;
    for (const ch of ALL_CHANNELS) {
      if (out[ch]) continue;
      const v = readString(nestedObj[ch]);
      if (v) out[ch] = v;
    }
  }

  return out;
}
