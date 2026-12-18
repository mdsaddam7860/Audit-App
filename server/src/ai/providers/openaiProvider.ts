import { computeAiCostUsd, resolveAllowedModel } from "../allowlist.js";
import {
  extractJsonObject,
  PROMPT_VERSION,
  RUBRIC_VERSION,
  UNTRUSTED_SYSTEM_GUARD,
  validateAndSanitizeAIResult,
} from "../promptGuard.js";
import type { AIAnalyzeInput, AIAnalyzeOutput, AIProviderAdapter } from "../types.js";

export class OpenAIProviderAdapter implements AIProviderAdapter {
  readonly name = "openai" as const;

  async analyze(input: AIAnalyzeInput): Promise<AIAnalyzeOutput> {
    const started = Date.now();
    const spec = resolveAllowedModel("openai", input.model);
    const timeoutMs = input.timeoutMs ?? 25_000;
    const visionUsed = spec.supportsVision && Boolean(input.screenshotBase64);

    const content: Array<Record<string, unknown>> = [
      {
        type: "text",
        text: `Audit channel: ${input.channel} | Target: ${input.target}
Metrics: ${JSON.stringify(input.metrics).slice(0, 4000)}
Return valid JSON only.`,
      },
    ];
    if (visionUsed && input.screenshotBase64) {
      content.push({
        type: "image_url",
        image_url: {
          url: `data:${input.screenshotMime || "image/png"};base64,${input.screenshotBase64}`,
        },
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${input.apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: spec.model,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: UNTRUSTED_SYSTEM_GUARD },
            { role: "user", content },
          ],
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`OpenAI HTTP ${res.status}: ${body.slice(0, 200)}`);
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const tokensIn = data.usage?.prompt_tokens ?? 0;
      const tokensOut = data.usage?.completion_tokens ?? 0;
      const parsed = extractJsonObject(data.choices?.[0]?.message?.content ?? "{}");
      const result = validateAndSanitizeAIResult(parsed);
      return {
        result,
        provider: "openai",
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
