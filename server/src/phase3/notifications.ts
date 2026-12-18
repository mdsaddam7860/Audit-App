export type NotificationTrigger =
  | "audit_finished"
  | "audit_failed"
  | "score_dropped"
  | "quota_80"
  | "quota_100";

export interface NotificationPayload {
  trigger: NotificationTrigger;
  auditId?: string;
  businessName?: string;
  score?: number;
  previousScore?: number;
  message: string;
}

export function formatSlackMessage(payload: NotificationPayload): Record<string, unknown> {
  const safeMessage = payload.message
    .replace(/\bAIza[0-9A-Za-z\-_]{20,}\b/g, "[REDACTED]")
    .replace(/\bsk-[A-Za-z0-9\-_]{12,}\b/g, "[REDACTED]");

  return {
    text: `[VisionAudit · ${payload.trigger}] ${safeMessage}`,
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*VisionAudit — ${payload.trigger}*\n${safeMessage}${
            payload.businessName ? `\n*Client:* ${payload.businessName}` : ""
          }${typeof payload.score === "number" ? `\n*Score:* ${payload.score}/100` : ""}`,
        },
      },
    ],
  };
}

export function detectScoreDrop(
  currentScore: number,
  previousScore: number | undefined,
  thresholdPoints = 10
): boolean {
  if (typeof previousScore !== "number") return false;
  return previousScore - currentScore >= thresholdPoints;
}
