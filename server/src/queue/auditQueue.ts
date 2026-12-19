import { Queue, Worker } from "bullmq";
import { redis } from "../config/redis.js";
import { prisma } from "../config/db.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { logActivity } from "../lib/activity.js";
import type { AuditChannel } from "../auditors/geminiAuditor.js";
import type { AiConfig } from "../auditors/aiAuditor.js";
import { runAuditOrchestrator } from "../auditors/orchestrator.js";

import {
  handleAuditCompletedSideEffects,
  recordUserNotification,
  runDueSchedulesTick,
} from "../phase3/automation.js";


const QUEUE_NAME = "visionaudit-express-jobs";

export interface AuditJobData {
  auditId: string;
  userId: string;
  inputs: Partial<Record<AuditChannel, string>>;
  aiConfig: AiConfig;
}

export const auditQueue = new Queue<AuditJobData>(QUEUE_NAME, {
  connection: redis,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: 200,
    removeOnFail: 200,
  },
});

export function startAuditWorker() {
  const worker = new Worker<AuditJobData>(
    QUEUE_NAME,
    async (job) => {
      const { auditId, userId, inputs, aiConfig } = job.data;
      logger.info("Audit job started", { auditId, provider: aiConfig?.provider, model: aiConfig?.model });

      await prisma.audit.update({ where: { id: auditId }, data: { status: "RUNNING" } });

      try {
        const result = await runAuditOrchestrator(
          auditId,
          inputs,
          aiConfig || { provider: "gemini", model: env.GEMINI_MODEL }
        );

        await prisma.audit.update({
          where: { id: auditId },
          data: {
            status: "DONE",
            overallScore: result.overallScore,
            resultJson: result as unknown as object,
            pdfKey: result.pdfKey,
            screenshotKeys: result.screenshotKeys,
            geminiTokensIn: result.geminiTokensIn,
            geminiTokensOut: result.geminiTokensOut,
            estimatedCostUsd: result.estimatedCostUsd,
            durationMs: result.durationMs,
            completedAt: new Date(),
          },
        });

        await logActivity({
          userId,
          action: "AUDIT_COMPLETED",
          resourceType: "Audit",
          resourceId: auditId,
          metadata: { overallScore: result.overallScore, costUsd: result.estimatedCostUsd },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error("Audit job failed", { auditId, error: message });

        await prisma.audit.update({
          where: { id: auditId },
          data: { status: "FAILED", errorMessage: message, completedAt: new Date() },
        });

        await redis.publish(
          `audit:progress:${auditId}`,
          JSON.stringify({ auditId, percent: 100, message, status: "FAILED" })
        );

        await logActivity({
          userId,
          action: "AUDIT_FAILED",
          resourceType: "Audit",
          resourceId: auditId,
          metadata: { error: message },
        });

        throw err;
      }
    },
    { connection: redis, concurrency: env.WORKER_CONCURRENCY }
  );

  return worker;
}
