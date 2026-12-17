import { env } from "../config/env.js";

export function estimateGeminiCostUsd(tokensIn: number, tokensOut: number): number {
  const cost =
    (Math.max(0, tokensIn) / 1_000_000) * env.GEMINI_INPUT_COST_PER_1M_USD +
    (Math.max(0, tokensOut) / 1_000_000) * env.GEMINI_OUTPUT_COST_PER_1M_USD;
  return Number(cost.toFixed(6));
}
