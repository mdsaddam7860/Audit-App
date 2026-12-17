import { GoogleGenAI, Type } from "@google/genai";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import type { AuditChannel, ChannelAuditResult } from "./geminiAuditor.js";

export type AiProvider = "gemini" | "openai" | "anthropic";

export interface AiConfig {
  provider: AiProvider;
  model: string;
  apiKey?: string;
}

export async function auditChannelWithAI(params: {
  channel: AuditChannel;
  target: string;
  screenshot: Buffer;
  metrics: Record<string, unknown>;
  aiConfig: AiConfig;
}): Promise<{ result: ChannelAuditResult; tokensIn: number; tokensOut: number }> {
  const { provider, model, apiKey } = params.aiConfig;
  const resolvedKey = apiKey?.trim() || (provider === "gemini" ? env.GEMINI_API_KEY : "");

  if (!resolvedKey) {
    throw new Error(`Missing API key for provider "${provider}".`);
  }

  const prompt = `You are VisionAudit, a senior digital marketing & UX auditor.
Analyze the attached screenshot and technical metrics for channel "${params.channel}" (${params.target}).
Metrics: ${JSON.stringify(params.metrics)}.
Return ONLY valid JSON with this exact shape:
{
  "score": <integer 0-100>,
  "statusBadge": "PASS" | "NEEDS_IMPROVEMENT" | "FAIL",
  "titleHandle": "<Business name, page title, or @handle visible on screen>",
  "headlineBio": "<Category, location, tagline, or bio visible on screen>",
  "socialProof": "<Ratings/reviews e.g. '5.0 Stars (70 Reviews)', followers, or 'N/A'>",
  "summary": "<concise 1-2 sentence executive summary>",
  "findings": [
    { "title": "...", "severity": "critical|high|medium|low", "description": "...", "recommendation": "..." }
  ]
}`;

  const base64Img = params.screenshot.toString("base64");
  let lastError: unknown;

  for (let attempt = 1; attempt <= env.GEMINI_MAX_RETRIES; attempt++) {
    try {
      let parsed: any;
      let tokensIn = 0;
      let tokensOut = 0;

      if (provider === "gemini") {
        const ai = new GoogleGenAI({ apiKey: resolvedKey });
        const response = await ai.models.generateContent({
          model: model || env.GEMINI_MODEL,
          contents: [{ inlineData: { mimeType: "image/png", data: base64Img } }, prompt],
          config: {
            responseMimeType: "application/json",
            temperature: 0.2,
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                score: { type: Type.INTEGER },
                statusBadge: { type: Type.STRING, enum: ["PASS", "NEEDS_IMPROVEMENT", "FAIL"] },
                titleHandle: { type: Type.STRING },
                headlineBio: { type: Type.STRING },
                socialProof: { type: Type.STRING },
                summary: { type: Type.STRING },
                findings: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      severity: { type: Type.STRING, enum: ["critical", "high", "medium", "low"] },
                      description: { type: Type.STRING },
                      recommendation: { type: Type.STRING },
                    },
                    required: ["title", "severity", "description", "recommendation"],
                  },
                },
              },
              required: ["score", "statusBadge", "titleHandle", "headlineBio", "socialProof", "summary", "findings"],
            },
          },
        });
        parsed = JSON.parse(response.text || "{}");
        tokensIn = response.usageMetadata?.promptTokenCount ?? 0;
        tokensOut = response.usageMetadata?.candidatesTokenCount ?? 0;
      } else if (provider === "openai") {
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${resolvedKey}`,
          },
          body: JSON.stringify({
            model,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: prompt },
                  { type: "image_url", image_url: { url: `data:image/png;base64,${base64Img}` } },
                ],
              },
            ],
          }),
        });
        if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
        const data: any = await res.json();
        parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}");
        tokensIn = data.usage?.prompt_tokens ?? 0;
        tokensOut = data.usage?.completion_tokens ?? 0;
      } else if (provider === "anthropic") {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": resolvedKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model,
            max_tokens: 2048,
            messages: [
              {
                role: "user",
                content: [
                  { type: "image", source: { type: "base64", media_type: "image/png", data: base64Img } },
                  { type: "text", text: prompt },
                ],
              },
            ],
          }),
        });
        if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text()}`);
        const data: any = await res.json();
        const text = data.content?.[0]?.text || "{}";
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        parsed = JSON.parse(jsonMatch ? jsonMatch[0] : text);
        tokensIn = data.usage?.input_tokens ?? 0;
        tokensOut = data.usage?.output_tokens ?? 0;
      }

      const score = Math.max(0, Math.min(100, Number(parsed.score) || 0));
      const badge =
        parsed.statusBadge || (score >= 75 ? "PASS" : score >= 50 ? "NEEDS_IMPROVEMENT" : "FAIL");

      return {
        result: {
          channel: params.channel,
          target: params.target,
          status: "OK",
          statusBadge: badge,
          titleHandle: String(parsed.titleHandle || ""),
          headlineBio: String(parsed.headlineBio || ""),
          socialProof: String(parsed.socialProof || "N/A"),
          score,
          summary: String(parsed.summary || ""),
          findings: Array.isArray(parsed.findings) ? parsed.findings : [],
          metrics: params.metrics,
        },
        tokensIn,
        tokensOut,
      };
    } catch (err) {
      lastError = err;
      logger.warn("AI audit retry", { attempt, provider, model, channel: params.channel, err: String(err) });
      await new Promise((r) => setTimeout(r, Math.pow(2, attempt) * 1000));
    }
  }

  throw new Error(`${provider} (${model}) failed after ${env.GEMINI_MAX_RETRIES} retries: ${String(lastError)}`);
}
