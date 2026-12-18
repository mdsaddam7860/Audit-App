import { GeminiProviderAdapter } from "./providers/geminiProvider.js";
import { OpenAIProviderAdapter } from "./providers/openaiProvider.js";
import { AnthropicProviderAdapter } from "./providers/anthropicProvider.js";
import type { AIProviderAdapter, AIProviderName } from "./types.js";

export * from "./types.js";
export * from "./allowlist.js";
export * from "./promptGuard.js";
export * from "./scoring.js";

const adapters: Record<AIProviderName, AIProviderAdapter> = {
  gemini: new GeminiProviderAdapter(),
  openai: new OpenAIProviderAdapter(),
  anthropic: new AnthropicProviderAdapter(),
};

export function getAIProvider(provider: AIProviderName): AIProviderAdapter {
  const adapter = adapters[provider];
  if (!adapter) throw new Error(`Unknown AI provider: ${provider}`);
  return adapter;
}
