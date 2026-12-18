import type { AIProviderName } from "./types.js";

export interface ModelSpec {
  provider: AIProviderName;
  model: string;
  supportsVision: boolean;
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
  isDefault?: boolean;
}

export const MODEL_ALLOWLIST: ModelSpec[] = [
  {
    provider: "gemini",
    model: "gemini-2.5-flash",
    supportsVision: true,
    inputUsdPerMillion: 0.3,
    outputUsdPerMillion: 2.5,
    isDefault: true,
  },
  {
    provider: "gemini",
    model: "gemini-2.5-pro",
    supportsVision: true,
    inputUsdPerMillion: 1.25,
    outputUsdPerMillion: 10.0,
  },
  {
    provider: "openai",
    model: "gpt-4o-mini",
    supportsVision: true,
    inputUsdPerMillion: 0.15,
    outputUsdPerMillion: 0.6,
  },
  {
    provider: "anthropic",
    model: "claude-3-5-haiku-latest",
    supportsVision: true,
    inputUsdPerMillion: 0.8,
    outputUsdPerMillion: 4.0,
  },
];

export function resolveAllowedModel(provider: AIProviderName, model?: string): ModelSpec {
  const candidates = MODEL_ALLOWLIST.filter((m) => m.provider === provider);
  if (!candidates.length) {
    throw new Error(`Unsupported AI provider: ${provider}`);
  }
  if (!model) {
    return candidates.find((m) => m.isDefault) ?? candidates[0];
  }
  const match = candidates.find((m) => m.model === model);
  if (!match) {
    throw new Error(`Model not in server allowlist: ${provider}/${model}`);
  }
  return match;
}

export function computeAiCostUsd(spec: ModelSpec, tokensIn: number, tokensOut: number): number {
  const inCost = (Math.max(0, tokensIn) / 1_000_000) * spec.inputUsdPerMillion;
  const outCost = (Math.max(0, tokensOut) / 1_000_000) * spec.outputUsdPerMillion;
  return Number((inCost + outCost).toFixed(6));
}
