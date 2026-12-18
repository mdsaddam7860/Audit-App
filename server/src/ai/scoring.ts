import type { DataQualityLabel, EvidenceRef, StructuredAIResult } from "./types.js";

export interface DeterministicScoreResult {
  score: number; // 0..100, never 0 for a failed/unavailable channel
  dataQualityScore: number; // 0..100
  dataQuality: DataQualityLabel;
  confidence: "high" | "medium" | "low";
  evidencePassRatio: number;
}

const CHANNEL_WEIGHTS: Record<string, number> = {
  website: 1.2,
  gmb: 1.2,
  instagram: 0.9,
  facebook: 0.9,
  youtube: 0.8,
  linkedin: 0.8,
};

export function computeDeterministicScore(params: {
  channel: string;
  status: "OK" | "PARTIAL" | "UNAVAILABLE";
  visionUsed: boolean;
  hasScreenshot: boolean;
  metricsCount: number;
  aiResult: StructuredAIResult;
}): DeterministicScoreResult {
  const evidence: EvidenceRef[] = params.aiResult.evidence ?? [];
  const totalEvidence = evidence.length;
  const passedEvidence = evidence.filter((e) => e.passed).length;
  const evidencePassRatio = totalEvidence > 0 ? passedEvidence / totalEvidence : 0.5;

  const severityPenalty = (params.aiResult.findings ?? []).reduce((acc, f) => {
    if (f.severity === "critical") return acc + 18;
    if (f.severity === "high") return acc + 12;
    if (f.severity === "medium") return acc + 6;
    return acc + 2;
  }, 0);

  const rawScore = Math.round(evidencePassRatio * 100 - severityPenalty * 0.5);
  const clampedScore = Math.max(10, Math.min(100, rawScore));

  let dq = 35;
  if (params.status === "OK") dq += 30;
  if (params.status === "PARTIAL") dq += 10;
  if (params.visionUsed && params.hasScreenshot) dq += 20;
  if (params.metricsCount >= 3) dq += 10;
  if (totalEvidence >= 3) dq += 5;
  const dataQualityScore = Math.max(0, Math.min(100, dq));

  const dataQuality: DataQualityLabel =
    params.status === "PARTIAL"
      ? "partial"
      : dataQualityScore >= 75
        ? "high"
        : dataQualityScore >= 45
          ? "medium"
          : "low";

  const confidence: "high" | "medium" | "low" =
    dataQualityScore >= 75 ? "high" : dataQualityScore >= 50 ? "medium" : "low";

  const weight = CHANNEL_WEIGHTS[params.channel.toLowerCase()] ?? 1.0;
  void weight;

  return {
    score: clampedScore,
    dataQualityScore,
    dataQuality,
    confidence,
    evidencePassRatio: Number(evidencePassRatio.toFixed(2)),
  };
}

export function detectLoginWallOrBotBlock(htmlOrText: string): string | null {
  const sample = htmlOrText.slice(0, 12000).toLowerCase();
  if (
    sample.includes("log in or sign up to continue") ||
    sample.includes("checkpoint/challenge") ||
    sample.includes("accounts/login/?next=")
  ) {
    return "login wall";
  }
  if (
    sample.includes("cf-browser-verification") ||
    sample.includes("verify you are human") ||
    sample.includes("access denied")
  ) {
    return "bot block";
  }
  return null;
}
