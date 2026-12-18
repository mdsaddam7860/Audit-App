import { computeAiCostUsd, resolveAllowedModel } from "../allowlist.js";
import {
  extractJsonObject,
  PROMPT_VERSION,
  RUBRIC_VERSION,
  UNTRUSTED_SYSTEM_GUARD,
  validateAndSanitizeAIResult,
} from "../promptGuard.js";
import type { AIAnalyzeInput, AIAnalyzeOutput, AIProviderAdapter } from "../types.js";

async function callGeminiOnce(params: {
  model: string;
  apiKey: string;
  prompt: string;
  screenshotBase64?: string;
  screenshotMime?: string;
  timeoutMs: number;
}): Promise<{ text: string; tokensIn: number; tokensOut: number }> {
  const parts: Array<Record<string, unknown>> = [{ text: params.prompt }];
  if (params.screenshotBase64) {
    parts.push({
      inline_data: {
        mime_type: params.screenshotMime || "image/png",
        data: params.screenshotBase64,
      },
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        system_instruction: { parts: [{ text: UNTRUSTED_SYSTEM_GUARD }] },
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
        contents: [{ role: "user", parts }],
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Gemini HTTP ${res.status}: ${errBody.slice(0, 200)}`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
    return {
      text,
      tokensIn: json.usageMetadata?.promptTokenCount ?? 0,
      tokensOut: json.usageMetadata?.candidatesTokenCount ?? 0,
    };
  } finally {
    clearTimeout(timer);
  }
}

export class GeminiProviderAdapter implements AIProviderAdapter {
  readonly name = "gemini" as const;

  async analyze(input: AIAnalyzeInput): Promise<AIAnalyzeOutput> {
    const started = Date.now();
    const spec = resolveAllowedModel("gemini", input.model);
    const timeoutMs = input.timeoutMs ?? 25_000;
    const visionUsed = spec.supportsVision && Boolean(input.screenshotBase64);

    const basePrompt = [
      `Audit channel: ${input.channel} | Target: ${input.target}`,
      `Metrics JSON: ${JSON.stringify(input.metrics).slice(0, 4000)}`,
      "Return JSON with keys: titleHandle, headlineBio, socialProof, summary, evidence[{signal,quoteOrRef,passed}], findings[{title,severity,description,recommendation,effort,impact,evidence}], extractedNap{name,category,phone,email,address,website}, blockedReason.",
    ].join("\n");

    let tokensIn = 0;
    let tokensOut = 0;
    let parsed: unknown;

    try {
      const first = await callGeminiOnce({
        model: spec.model,
        apiKey: input.apiKey,
        prompt: basePrompt,
        screenshotBase64: visionUsed ? input.screenshotBase64 : undefined,
        screenshotMime: input.screenshotMime,
        timeoutMs,
      });
      tokensIn += first.tokensIn;
      tokensOut += first.tokensOut;
      parsed = extractJsonObject(first.text);
    } catch {
      const repair = await callGeminiOnce({
        model: spec.model,
        apiKey: input.apiKey,
        prompt: `${basePrompt}\nYour previous output was not valid JSON. Return ONLY valid JSON.`,
        timeoutMs,
      });
      tokensIn += repair.tokensIn;
      tokensOut += repair.tokensOut;
      parsed = extractJsonObject(repair.text);
    }

    const result = validateAndSanitizeAIResult(parsed);
    const costUsd = computeAiCostUsd(spec, tokensIn, tokensOut);

    return {
      result,
      provider: "gemini",
      model: spec.model,
      promptVersion: PROMPT_VERSION,
      rubricVersion: RUBRIC_VERSION,
      tokensIn,
      tokensOut,
      latencyMs: Date.now() - started,
      costUsd,
      visionUsed,
      dataQuality: visionUsed ? "high" : "medium",
    };
  }
}
