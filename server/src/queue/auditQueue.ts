import { Queue, Worker } from "bullmq";
import type { Prisma } from "@prisma/client";
import { redis } from "../config/redis.js";
import { prisma } from "../config/db.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { logActivity } from "../lib/activity.js";
import { extractChannelTargets } from "../lib/channelTargets.js";
import { publishAuditEvent } from "../events/auditEvents.js";
import type { AuditChannel } from "../auditors/geminiAuditor.js";
import type { AiConfig } from "../auditors/aiAuditor.js";
import { runAuditOrchestrator } from "../auditors/orchestrator.js";
import { engineForInputs } from "../engine/mode.js";
import {
  runUnifiedAuditViaEngine,
  type AuditRunOutcome,
} from "../auditors/unifiedOrchestrator.js";

import {
  handleAuditCompletedSideEffects,
  recordUserNotification,
  runDueSchedulesTick,
} from "../phase3/automation.js";

const QUEUE_NAME = "visionaudit-express-jobs";
const CANCEL_MESSAGE = "Cancelled by user";
const SCHEDULER_LOCK_KEY = "lock:audit-scheduler";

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

class AuditCancelledError extends Error {
  constructor() {
    super(CANCEL_MESSAGE);
    this.name = "AuditCancelledError";
  }
}

/** Strips API keys that may be echoed back inside upstream error messages. */
function redactSecrets(text: string): string {
  return text.replace(/AIza[0-9A-Za-z_-]{20,}/g, "[redacted-key]").slice(0, 1000);
}

async function isCancelled(auditId: string): Promise<boolean> {
  const row = await prisma.audit.findUnique({
    where: { id: auditId },
    select: { status: true, errorMessage: true },
  });
  return !row || (row.status === "FAILED" && row.errorMessage === CANCEL_MESSAGE);
}

async function runLegacyOrchestrator(
  auditId: string,
  inputs: Partial<Record<AuditChannel, string>>,
  aiConfig: AiConfig
): Promise<AuditRunOutcome> {
  const result = await runAuditOrchestrator(auditId, inputs, aiConfig);
  return {
    overallScore: result.overallScore,
    resultJson: {
      ...(result as unknown as Record<string, unknown>),
      engine: "legacy",
      summary: result.executiveSummary,
    },
    pdfKey: result.pdfKey,
    screenshotKeys: result.screenshotKeys,
    geminiTokensIn: result.geminiTokensIn,
    geminiTokensOut: result.geminiTokensOut,
    estimatedCostUsd: result.estimatedCostUsd,
    durationMs: result.durationMs,
  };
}

export function startAuditWorker() {
  const worker = new Worker<AuditJobData>(
    QUEUE_NAME,
    async (job) => {
      const { auditId, userId } = job.data;
      const aiConfig: AiConfig = job.data.aiConfig || { provider: "gemini", model: env.GEMINI_MODEL };
      // Schedules / reaudits may carry extra keys (businessName, defaultTargets...) — keep channels only.
      const channelInputs = extractChannelTargets(job.data.inputs);
      const engineMode = engineForInputs(channelInputs);
      const useUnifiedEngine = engineMode !== "legacy";
      const maxAttempts = job.opts.attempts ?? 1;
      const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;

      logger.info("Audit job started", {
        auditId,
        engine: engineMode,
        provider: aiConfig.provider,
        model: aiConfig.model,
        attempt: job.attemptsMade + 1,
      });

      if (await isCancelled(auditId)) {
        logger.info("Audit cancelled before start; skipping", { auditId });
        return;
      }

      await prisma.audit.update({ where: { id: auditId }, data: { status: "RUNNING" } });

      const abort = new AbortController();
      const cancelPoll = setInterval(() => {
        void isCancelled(auditId)
          .then((cancelled) => {
            if (cancelled && !abort.signal.aborted) abort.abort(new AuditCancelledError());
          })
          .catch(() => undefined);
      }, 5000);

      try {
        const outcome = useUnifiedEngine
          ? await runUnifiedAuditViaEngine({ auditId, inputs: channelInputs, aiConfig, signal: abort.signal })
          : await runLegacyOrchestrator(auditId, channelInputs, aiConfig);

        if (await isCancelled(auditId)) throw new AuditCancelledError();

        // Persist the business name so share links / notifications can show it.
        const existing = await prisma.audit.findUnique({ where: { id: auditId }, select: { inputs: true } });
        const baseInputs =
          existing?.inputs && typeof existing.inputs === "object" && !Array.isArray(existing.inputs)
            ? (existing.inputs as Record<string, unknown>)
            : {};
        const mergedInputs: Record<string, unknown> = {
          ...baseInputs,
          ...(typeof baseInputs.businessName === "string" && baseInputs.businessName
            ? {}
            : outcome.businessName
              ? { businessName: outcome.businessName }
              : {}),
        };

        await prisma.audit.update({
          where: { id: auditId },
          data: {
            status: "DONE",
            inputs: mergedInputs as Prisma.InputJsonObject,
            overallScore: outcome.overallScore,
            resultJson: outcome.resultJson as Prisma.InputJsonObject,
            pdfKey: outcome.pdfKey,
            screenshotKeys: outcome.screenshotKeys,
            geminiTokensIn: outcome.geminiTokensIn,
            geminiTokensOut: outcome.geminiTokensOut,
            estimatedCostUsd: outcome.estimatedCostUsd,
            durationMs: outcome.durationMs,
            errorMessage: null,
            completedAt: new Date(),
          },
        });

        await publishAuditEvent(auditId, {
          type: "audit_done",
          step: "done",
          percent: 100,
          message: "Audit complete!",
        }).catch((err) => logger.warn("Failed to publish audit_done", { auditId, err: String(err) }));

        await logActivity({
          userId,
          action: "AUDIT_COMPLETED",
          resourceType: "Audit",
          resourceId: auditId,
          metadata: {
            overallScore: outcome.overallScore,
            costUsd: outcome.estimatedCostUsd,
            engine: useUnifiedEngine ? "unified-sidecar" : "legacy",
          },
        });

        // Side effects must never flip a finished audit back to FAILED.
        try {
          await handleAuditCompletedSideEffects({
            auditId,
            userId,
            overallScore: outcome.overallScore,
            inputs: mergedInputs,
            resultJson: outcome.resultJson,
            slackWebhookUrl: env.SLACK_WEBHOOK_URL || undefined,
          });
        } catch (sideEffectErr) {
          logger.error("Audit completion side effects failed", {
            auditId,
            err: sideEffectErr instanceof Error ? sideEffectErr.message : String(sideEffectErr),
          });
        }
      } catch (err) {
        if (err instanceof AuditCancelledError) {
          logger.info("Audit cancelled while running", { auditId });
          await publishAuditEvent(auditId, {
            type: "audit_cancelled",
            step: "failed",
            message: CANCEL_MESSAGE,
          }).catch(() => undefined);
          return; // do not rethrow: cancelled jobs must not be retried
        }

        const message = redactSecrets(err instanceof Error ? err.message : String(err));
        logger.error("Audit job failed", { auditId, error: message, finalAttempt: isFinalAttempt });

        if (!isFinalAttempt) {
          await prisma.audit.update({ where: { id: auditId }, data: { status: "QUEUED" } });
          await publishAuditEvent(auditId, {
            type: "channel_progress",
            step: "queued",
            percent: 0,
            message: `Attempt ${job.attemptsMade + 1} failed (${message}). Retrying...`,
          }).catch(() => undefined);
          throw err;
        }

        await prisma.audit.update({
          where: { id: auditId },
          data: { status: "FAILED", errorMessage: message, completedAt: new Date() },
        });

        await publishAuditEvent(auditId, {
          type: "audit_failed",
          step: "failed",
          percent: 100,
          message,
        }).catch(() => undefined);

        await logActivity({
          userId,
          action: "AUDIT_FAILED",
          resourceType: "Audit",
          resourceId: auditId,
          metadata: { error: message },
        });

        try {
          await recordUserNotification({
            userId,
            trigger: "audit_failed",
            auditId,
            message: `Audit ${auditId} failed: ${message}`.slice(0, 500),
            slackWebhookUrl: env.SLACK_WEBHOOK_URL || undefined,
          });
        } catch (notifyErr) {
          logger.error("Failed to record audit_failed notification", {
            auditId,
            err: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
          });
        }

        throw err;
      } finally {
        clearInterval(cancelPoll);
      }
    },
    { connection: redis, concurrency: env.WORKER_CONCURRENCY }
  );

  worker.on("error", (err) => logger.error("Audit worker error", { err: err.message }));

  return worker;
}

/**
 * Periodic runner for due client schedules. Only started when
 * ENABLE_AUDIT_SCHEDULER === "true" (see index.ts). A short Redis lock keeps
 * multi-instance deployments from enqueueing the same schedule twice.
 */
export function startAuditScheduler(): { stop: () => void } {
  const intervalMs = env.AUDIT_SCHEDULER_INTERVAL_MS;
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const lock = await redis.set(
        SCHEDULER_LOCK_KEY,
        String(process.pid),
        "PX",
        Math.max(1000, intervalMs - 1000),
        "NX"
      );
      if (lock !== "OK") return;

      const { enqueued, skipped } = await runDueSchedulesTick({
        enqueueAudit: async ({ userId, inputs }) => {
          const inputsObj = (inputs ?? {}) as Record<string, unknown>;
          const targets = extractChannelTargets(inputsObj);
          const businessName = typeof inputsObj.businessName === "string" ? inputsObj.businessName : "client";

          if (!Object.keys(targets).length) {
            logger.warn("Scheduled audit skipped: client has no default targets", { userId, businessName });
            await recordUserNotification({
              userId,
              trigger: "audit_failed",
              businessName,
              message: `Scheduled audit skipped for ${businessName}: no default channel targets are configured.`,
            });
            return;
          }

          const audit = await prisma.audit.create({
            data: {
              userId,
              type: "UNIFIED",
              status: "QUEUED",
              inputs: { ...targets, ...inputsObj } as Prisma.InputJsonObject,
            },
          });

          await auditQueue.add("run-audit", {
            auditId: audit.id,
            userId,
            inputs: targets,
            aiConfig: { provider: "gemini", model: env.GEMINI_MODEL },
          });

          await logActivity({
            userId,
            action: "AUDIT_STARTED",
            resourceType: "Audit",
            resourceId: audit.id,
            metadata: { scheduled: true, businessName },
          });
        },
      });

      if (enqueued || skipped) {
        logger.info("Audit scheduler tick complete", { enqueued, skipped });
      }
    } catch (err) {
      logger.error("Audit scheduler tick failed", { err: err instanceof Error ? err.message : String(err) });
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref();
  const first = setTimeout(() => void tick(), 5000);
  first.unref();
  logger.info("Audit scheduler enabled", { intervalMs });

  return {
    stop: () => {
      clearInterval(timer);
      clearTimeout(first);
    },
  };
}
