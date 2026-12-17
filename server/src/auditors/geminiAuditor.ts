export interface ChannelFinding {
  title: string;
  severity: "critical" | "high" | "medium" | "low";
  description: string;
  recommendation: string;
}

export type AuditChannel = "website" | "instagram" | "facebook" | "gmb" | "youtube" | "linkedin";

export interface ChannelAuditResult {
  channel: AuditChannel;
  target: string;
  status: "OK" | "UNAVAILABLE";
  statusBadge?: "PASS" | "NEEDS_IMPROVEMENT" | "FAIL";
  titleHandle?: string;
  headlineBio?: string;
  socialProof?: string;
  errorReason?: string;
  score?: number;
  summary: string;
  findings: ChannelFinding[];
  metrics: Record<string, unknown>;
  screenshotKey?: string;
}
