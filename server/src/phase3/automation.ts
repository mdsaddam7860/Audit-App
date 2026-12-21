import { AuditStatus, ChecklistStatus, Prisma } from "@prisma/client";
import { prisma } from "../config/db.js";
import {
    carryForwardChecklist,
    type ChecklistItem as Phase3ChecklistItem,
    type ChecklistStatus as Phase3ChecklistStatus,
} from "./checklist.js";
import {
    detectScoreDrop,
    formatSlackMessage,
    type NotificationTrigger,
} from "./notifications.js";
import { resolveCronExpression, shouldSkipForQuota } from "./schedules.js";

export async function recordUserNotification(params: {
    userId: string;
    trigger: NotificationTrigger;
    message: string;
    auditId?: string;
    businessName?: string;
    score?: number;
    previousScore?: number;
    slackWebhookUrl?: string;
}): Promise<void> {
    const titleMap: Record<NotificationTrigger, string> = {
        audit_finished: "Audit completed",
        audit_failed: "Audit failed",
        score_dropped: "Score drop detected",
        quota_80: "Quota at 80%",
        quota_100: "Quota reached",
    };

    await prisma.notification.create({
        data: {
            userId: params.userId,
            title: titleMap[params.trigger],
            message: params.message,
            read: false,
        },
    });

    if (params.slackWebhookUrl) {
        const body = formatSlackMessage({
            trigger: params.trigger,
            auditId: params.auditId,
            businessName: params.businessName,
            score: params.score,
            previousScore: params.previousScore,
            message: params.message,
        });

        await fetch(params.slackWebhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        }).catch(() => {
            // Non-blocking: webhook failures should not fail the audit job.
        });
    }
}

export async function handleAuditCompletedSideEffects(params: {
    auditId: string;
    userId: string;
    overallScore: number | null;
    inputs: unknown;
    resultJson: unknown;
    slackWebhookUrl?: string;
}): Promise<void> {
    const inputsObj =
        params.inputs && typeof params.inputs === "object"
            ? (params.inputs as Record<string, unknown>)
            : {};
    const businessName =
        typeof inputsObj.businessName === "string" ? inputsObj.businessName : undefined;

    await recordUserNotification({
        userId: params.userId,
        trigger: "audit_finished",
        auditId: params.auditId,
        businessName,
        score: params.overallScore ?? undefined,
        message: businessName
            ? `Audit finished for ${businessName}${typeof params.overallScore === "number" ? ` (${params.overallScore}/100)` : ""}.`
            : `Audit ${params.auditId} finished.`,
        slackWebhookUrl: params.slackWebhookUrl,
    });

    // Score-drop check against the most recent earlier completed audit for this user.
    if (typeof params.overallScore === "number") {
        const previous = await prisma.audit.findFirst({
            where: {
                userId: params.userId,
                id: { not: params.auditId },
                status: AuditStatus.DONE,
                deletedAt: null,
                overallScore: { not: null },
            },
            orderBy: { completedAt: "desc" },
            select: { overallScore: true },
        });

        if (
            previous?.overallScore !== null &&
            previous?.overallScore !== undefined &&
            detectScoreDrop(params.overallScore, previous.overallScore)
        ) {
            await recordUserNotification({
                userId: params.userId,
                trigger: "score_dropped",
                auditId: params.auditId,
                businessName,
                score: params.overallScore,
                previousScore: previous.overallScore,
                message: `Score dropped from ${previous.overallScore} to ${params.overallScore}${businessName ? ` for ${businessName}` : ""}.`,
                slackWebhookUrl: params.slackWebhookUrl,
            });
        }
    }

    // Carry forward open checklist items from the user's previous completed audit.
    const prevAudit = await prisma.audit.findFirst({
        where: {
            userId: params.userId,
            id: { not: params.auditId },
            status: AuditStatus.DONE,
            deletedAt: null,
        },
        orderBy: { completedAt: "desc" },
        select: {
            checklistItems: {
                select: {
                    id: true,
                    channel: true,
                    title: true,
                    status: true,
                    assigneeId: true,
                    dueDate: true,
                    notes: true,
                },
            },
        },
    });

    if (prevAudit && prevAudit.checklistItems.length > 0) {
        const resultObj =
            params.resultJson && typeof params.resultJson === "object"
                ? (params.resultJson as { recommendations?: Array<{ channel?: string; title?: string }> })
                : {};
        const recKeys = new Set(
            (resultObj.recommendations ?? []).map(
                (r) => `${(r.channel ?? "general").toLowerCase()}::${(r.title ?? "").trim().toLowerCase()}`
            )
        );

        const previousRows: Phase3ChecklistItem[] = prevAudit.checklistItems.map((row) => ({
            id: row.id,
            channel: row.channel,
            title: row.title,
            status: row.status as Phase3ChecklistStatus,
            assigneeId: row.assigneeId,
            dueDate: row.dueDate ? row.dueDate.toISOString() : null,
            notes: row.notes ?? undefined,
        }));

        // Any previous check no longer present in recommendations is treated as passing.
        const passingChecks = previousRows
            .filter((row) => !recKeys.has(`${row.channel.toLowerCase()}::${row.title.trim().toLowerCase()}`))
            .map((row) => ({ channel: row.channel, title: row.title }));

        const { carried } = carryForwardChecklist(previousRows, passingChecks);
        if (carried.length > 0) {
            await prisma.checklistItem.createMany({
                data: carried.map((item) => ({
                    auditId: params.auditId,
                    channel: item.channel,
                    title: item.title,
                    status: item.status as ChecklistStatus,
                    assigneeId: item.assigneeId ?? null,
                    dueDate: item.dueDate ? new Date(item.dueDate) : null,
                    notes: item.notes ?? null,
                })),
            });
        }
    }
}

export async function runDueSchedulesTick(params: {
    enqueueAudit: (payload: {
        userId: string;
        inputs: Prisma.InputJsonValue;
    }) => Promise<void>;
    quotaLimit?: number;
    costLimitUsd?: number;
    now?: Date;
}): Promise<{ enqueued: number; skipped: number }> {
    const now = params.now ?? new Date();
    const quotaLimit = params.quotaLimit ?? Number(process.env.MONTHLY_AUDIT_QUOTA ?? 0);
    const costLimitUsd = params.costLimitUsd ?? Number(process.env.MONTHLY_COST_CAP_USD ?? 0);

    const schedules = await prisma.auditSchedule.findMany({
        where: { paused: false },
        include: {
            client: {
                select: {
                    id: true,
                    userId: true,
                    name: true,
                    defaultTargets: true,
                    competitors: true,
                },
            },
        },
    });

    let enqueued = 0;
    let skipped = 0;

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    for (const sched of schedules) {
        const helperFreq =
            sched.frequency === "MONTHLY"
                ? "monthly"
                : sched.frequency === "CUSTOM"
                    ? "custom"
                    : "weekly";

        // Validate stored cron config before scheduling. A single bad schedule
        // must not abort the whole tick.
        try {
            resolveCronExpression({
                frequency: helperFreq,
                cronExpression: sched.cronExpression,
            });
        } catch {
            skipped += 1;
            continue;
        }

        const minIntervalMs =
            sched.frequency === "MONTHLY"
                ? 27 * 24 * 60 * 60 * 1000
                : sched.frequency === "WEEKLY"
                    ? 6 * 24 * 60 * 60 * 1000
                    : 60 * 60 * 1000;

        if (sched.lastRunAt && now.getTime() - sched.lastRunAt.getTime() < minIntervalMs) {
            continue;
        }

        const usage = await prisma.audit.aggregate({
            where: {
                userId: sched.client.userId,
                createdAt: { gte: monthStart },
                deletedAt: null,
            },
            _count: { _all: true },
            _sum: { estimatedCostUsd: true },
        });

        const usedAudits = usage._count._all;
        const usedCostUsd = usage._sum.estimatedCostUsd ?? 0;

        const quotaDecision = shouldSkipForQuota({
            usedAudits,
            quotaLimit,
            usedCostUsd,
            costLimitUsd,
        });

        if (quotaDecision.skip) {
            skipped += 1;
            await recordUserNotification({
                userId: sched.client.userId,
                trigger: "quota_100",
                businessName: sched.client.name,
                message: quotaDecision.reason ?? "Quota limit reached; scheduled audit skipped.",
            });
            continue;
        }

        if (quotaLimit > 0 && usedAudits / quotaLimit >= 0.8) {
            await recordUserNotification({
                userId: sched.client.userId,
                trigger: "quota_80",
                businessName: sched.client.name,
                message: `Monthly audit usage is at ${usedAudits}/${quotaLimit} for ${sched.client.name}.`,
            });
        }

        const inputs: Prisma.InputJsonObject = {
            businessName: sched.client.name,
            clientId: sched.client.id,
            defaultTargets: (sched.client.defaultTargets ?? {}) as Prisma.InputJsonValue,
            competitors: sched.client.competitors,
            triggeredByScheduleId: sched.id,
        };

        await params.enqueueAudit({ userId: sched.client.userId, inputs });
        await prisma.auditSchedule.update({
            where: { id: sched.id },
            data: { lastRunAt: now },
        });
        enqueued += 1;
    }

    return { enqueued, skipped };
}
