export type AIProviderName = "gemini" | "openai" | "anthropic";

export type DataQualityLabel = "high" | "medium" | "low" | "partial";

export interface EvidenceRef {
  signal: string;
  quoteOrRef: string;
  passed: boolean;
}

export interface StructuredFinding {
  title: string;
  severity: "critical" | "high" | "medium" | "low";
  description: string;
  recommendation: string;
  effort: "low" | "medium" | "high";
  impact: "low" | "medium" | "high";
  evidence?: string;
}

export interface StructuredAIResult {
  titleHandle?: string;
  headlineBio?: string;
  socialProof?: string;
  summary: string;
  evidence: EvidenceRef[];
  findings: StructuredFinding[];
  extractedNap?: {
    name?: string;
    category?: string;
    phone?: string;
    email?: string;
    address?: string;
    website?: string;
  };
  blockedReason?: string;
}

export interface AIAnalyzeInput {
  provider: AIProviderName;
  model: string;
  channel: string;
  target: string;
  metrics: Record<string, unknown>;
  screenshotBase64?: string;
  screenshotMime?: string;
  apiKey: string;
  timeoutMs?: number;
  maxCostUsd?: number;
}

export interface AIAnalyzeOutput {
  result: StructuredAIResult;
  provider: AIProviderName;
  model: string;
  promptVersion: string;
  rubricVersion: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  costUsd: number;
  visionUsed: boolean;
  dataQuality: DataQualityLabel;
}

export interface AIProviderAdapter {
  readonly name: AIProviderName;
  analyze(input: AIAnalyzeInput): Promise<AIAnalyzeOutput>;
}
