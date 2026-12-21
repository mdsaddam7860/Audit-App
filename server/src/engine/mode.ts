/**
 * mode.ts — decides which audit engine runs.
 *
 *   native  : in-process TypeScript engine (default when no sidecar URL is set)
 *   sidecar : external Python FastAPI engine at UNIFIED_ENGINE_URL
 *   legacy  : the original simple in-process auditor (also used automatically for
 *             audits that only contain channels the unified engine does not cover)
 *
 * ENGINE_MODE=auto (default): sidecar if UNIFIED_ENGINE_URL is set, otherwise native.
 */
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { UNIFIED_ENGINE_CHANNELS } from "../lib/channelTargets.js";
import { isUnifiedEngineConfigured } from "../auditors/unifiedEngineClient.js";

export type EngineMode = "native" | "sidecar" | "legacy";

let warned = false;

export function resolveEngineMode(): EngineMode {
  const configured = env.ENGINE_MODE;
  if (configured === "legacy") return "legacy";
  if (configured === "native") return "native";
  if (configured === "sidecar") {
    if (isUnifiedEngineConfigured()) return "sidecar";
    if (!warned) {
      warned = true;
      logger.warn("ENGINE_MODE=sidecar but UNIFIED_ENGINE_URL is empty; using the native engine instead");
    }
    return "native";
  }
  return isUnifiedEngineConfigured() ? "sidecar" : "native";
}

/** Engine to use for a given set of channel inputs (falls back to legacy for youtube/linkedin-only audits). */
export function engineForInputs(inputs: Partial<Record<string, string>>): EngineMode {
  const mode = resolveEngineMode();
  if (mode === "legacy") return mode;
  const hasUnifiedChannel = UNIFIED_ENGINE_CHANNELS.some((c) => Boolean(inputs[c]?.trim()));
  return hasUnifiedChannel ? mode : "legacy";
}
