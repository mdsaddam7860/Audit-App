export type ScheduleFrequency = "weekly" | "monthly" | "custom";

export interface AuditScheduleConfig {
  id: string;
  clientId: string;
  frequency: ScheduleFrequency;
  cronExpression?: string;
  timezone: string;
  paused: boolean;
  lastRunAt?: string | null;
}

export function resolveCronExpression(cfg: Pick<AuditScheduleConfig, "frequency" | "cronExpression">): string {
  if (cfg.frequency === "weekly") return "0 9 * * 1";
  if (cfg.frequency === "monthly") return "0 9 1 * *";
  const custom = (cfg.cronExpression ?? "").trim();
  if (!custom || custom.split(/\s+/).length !== 5) {
    throw new Error("Custom schedule requires a valid 5-field cron expression");
  }
  return custom;
}

export function shouldSkipForQuota(params: {
  usedAudits: number;
  quotaLimit: number;
  usedCostUsd: number;
  costLimitUsd: number;
}): { skip: boolean; reason?: string } {
  if (params.quotaLimit > 0 && params.usedAudits >= params.quotaLimit) {
    return { skip: true, reason: `Monthly audit quota reached (${params.usedAudits}/${params.quotaLimit})` };
  }
  if (params.costLimitUsd > 0 && params.usedCostUsd >= params.costLimitUsd) {
    return { skip: true, reason: `Monthly cost cap reached ($${params.usedCostUsd.toFixed(2)}/$${params.costLimitUsd.toFixed(2)})` };
  }
  return { skip: false };
}
