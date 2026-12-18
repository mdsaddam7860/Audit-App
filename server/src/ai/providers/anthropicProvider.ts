import { computeAiCostUsd, resolveAllowedModel } from "../allowlist.js";
import {
  extractJsonObject,
  PROMPT_VERSION,
  RUBRIC_VERSION,
  UNTRUSTED_SYSTEM_GUARD,
  validateAndSanitizeAIResult,
} from "../promptGuard.js";
import type { AIAnalyzeInput, AIAnalyzeOutput, AIProviderAdapter } from "../types.js";

export class AnthropicProviderAdapter implements AIProviderAdapter {
  readonly name = "anthropic" as const;

  async analyze(input: AIAnalyzeInput): Promise<AIAnalyzeOutput> {
    const started = Date.now();
    const spec = resolveAllowedModel("anthropic", input.model);
    const timeoutMs = input.timeoutMs ?? 25_000;
    const visionUsed = spec.supportsVision && Boolean(input.screenshotBase64);

    const content: Array<Record<string, unknown>> = [];
    if (visionUsed && input.screenshotBase64) {
      content.push({
        type: "image",
        source: {
          type: "base64",
          media_type: input.screenshotMime || "image/png",
          data: input.screenshotBase64,
        },
      });
    }
    content.push({
      type: "text",
      text: `Audit channel: ${input.channel} | Target: ${input.target}
Metrics: ${JSON.stringify(input.metrics).slice(0, 4000)}
Return valid JSON only.`,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": input.apiKey,
          "anthropic-version": "2023-06-01",
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: spec.model,
          max_tokens: 2048,
          temperature: 0,
          system: UNTRUSTED_SYSTEM_GUARD,
          messages: [{ role: "user", content }],
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Anthropic HTTP ${res.status}: ${body.slice(0, 200)}`);
      }
      const data = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const tokensIn = data.usage?.input_tokens ?? 0;
      const tokensOut = data.usage?.output_tokens ?? 0;
      const textBlock = data.content?.find((b) => b.type === "text")?.text ?? "{}";
      const parsed = extractJsonObject(textBlock);
      const result = validateAndSanitizeAIResult(parsed);
      return {
        result,
        provider: "anthropic",
        model: spec.model,
        promptVersion: PROMPT_VERSION,
        rubricVersion: RUBRIC_VERSION,
        tokensIn,
        tokensOut,
        latencyMs: Date.now() - started,
        costUsd: computeAiCostUsd(spec, tokensIn, tokensOut),
        visionUsed,
        dataQuality: visionUsed ? "high" : "medium",
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
