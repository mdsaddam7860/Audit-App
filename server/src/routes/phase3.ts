import { Router, type Request, type Response } from "express";
import { ChecklistStatus, ScheduleFrequency } from "@prisma/client";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { prisma } from "../config/db.js";
import { normalizeClientInput } from "../phase3/clients.js";
import { resolveCronExpression } from "../phase3/schedules.js";
import { generateOpaqueToken, hashToken, verifyTokenHash } from "../phase3/shareLinks.js";

export const phase3Router = Router();

function getUserId(req: Request): string {
    const user = (req as Request & { user?: { id?: string } }).user;
    return user?.id ?? "";
}

function getWebBaseUrl(): string {
    return (
        process.env.WEB_APP_URL ??
        process.env.FRONTEND_URL ??
        "http://localhost:3000"
    ).replace(/\/+$/, "");
}

function toPrismaFrequency(
    freq: unknown
): { prismaFreq: ScheduleFrequency; helperFreq: "weekly" | "monthly" | "custom" } {
    const normalized = String(freq ?? "weekly").toLowerCase();
    if (normalized === "monthly") {
        return { prismaFreq: ScheduleFrequency.MONTHLY, helperFreq: "monthly" };
    }
    if (normalized === "custom") {
        return { prismaFreq: ScheduleFrequency.CUSTOM, helperFreq: "custom" };
    }
    return { prismaFreq: ScheduleFrequency.WEEKLY, helperFreq: "weekly" };
}

// Public read-only share viewer (NO requireAuth)
phase3Router.get("/share/:token", async (req: Request, res: Response) => {
    try {
        const rawToken = String(req.params.token ?? "").trim();
        if (!rawToken) {
            res.status(400).json({ error: "Share token is required" });
            return;
        }

        const tokenHash = hashToken(rawToken);
        const link = await prisma.shareLink.findUnique({
            where: { tokenHash },
            include: {
                audit: {
                    select: {
                        id: true,
                        status: true,
                        overallScore: true,
                        completedAt: true,
                        inputs: true,
                        resultJson: true,
                        deletedAt: true,
                    },
                },
            },
        });

        if (!link || !verifyTokenHash(rawToken, link.tokenHash) || link.audit.deletedAt) {
            res.status(404).json({ error: "Share link not found or expired" });
            return;
        }

        if (link.expiresAt.getTime() < Date.now()) {
            await prisma.shareLink.delete({ where: { id: link.id } }).catch(() => { });
            res.status(410).json({ error: "Share link has expired" });
            return;
        }

        const inputs = (link.audit.inputs ?? {}) as Record<string, unknown>;
        const result = (link.audit.resultJson ?? {}) as Record<string, unknown>;

        res.json({
            id: link.audit.id,
            businessName:
                typeof inputs.businessName === "string" ? inputs.businessName : undefined,
            status: link.audit.status,
            overallScore: link.audit.overallScore,
            completedAt: link.audit.completedAt?.toISOString() ?? null,
            summary: typeof result.summary === "string" ? result.summary : null,
        });
    } catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to load shared audit",
        });
    }
});

phase3Router.use(requireAuth);

phase3Router.get("/audits/compare", async (req: Request, res: Response) => {
    try {
        const ids = Array.from(
            new Set(
                String(req.query.ids ?? "")
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
            )
        ).slice(0, 5);

        if (!ids.length) {
            res.json({ audits: [] });
            return;
        }

        const audits = await prisma.audit.findMany({
            where: { id: { in: ids }, deletedAt: null },
            select: {
                id: true,
                status: true,
                overallScore: true,
                inputs: true,
                resultJson: true,
                createdAt: true,
                completedAt: true,
            },
            orderBy: { createdAt: "desc" },
        });

        res.json({ audits });
    } catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to compare audits",
        });
    }
});

phase3Router.post(
    "/audits/:id/share",
    requireRole("ADMIN", "MEMBER"),
    async (req: Request, res: Response) => {
        try {
            const auditId = String(req.params.id ?? "").trim();
            const audit = await prisma.audit.findFirst({
                where: { id: auditId, deletedAt: null },
                select: { id: true },
            });
            if (!audit) {
                res.status(404).json({ error: "Audit not found" });
                return;
            }

            const { rawToken, tokenHash, prefix } = generateOpaqueToken("va_");
            const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

            await prisma.shareLink.create({
                data: { auditId, tokenHash, prefix, expiresAt },
            });

            res.status(201).json({
                url: `${getWebBaseUrl()}/share/${rawToken}`,
                token: rawToken,
                expiresAt: expiresAt.toISOString(),
            });
        } catch (err) {
            res.status(500).json({
                error: err instanceof Error ? err.message : "Failed to create share link",
            });
        }
    }
);

phase3Router.get("/audits/:id/checklist", async (req: Request, res: Response) => {
    try {
        const auditId = String(req.params.id ?? "").trim();
        const audit = await prisma.audit.findFirst({
            where: { id: auditId, deletedAt: null },
            select: { id: true, resultJson: true },
        });
        if (!audit) {
            res.status(404).json({ error: "Audit not found" });
            return;
        }

        let items = await prisma.checklistItem.findMany({
            where: { auditId },
            orderBy: { createdAt: "asc" },
        });

        if (items.length === 0 && audit.resultJson && typeof audit.resultJson === "object") {
            const recs = (audit.resultJson as { recommendations?: unknown[] }).recommendations;
            if (Array.isArray(recs) && recs.length > 0) {
                const seedData = recs
                    .slice(0, 25)
                    .map((rec) => {
                        if (!rec || typeof rec !== "object") return null;
                        const r = rec as { channel?: string; title?: string; description?: string };
                        const title = (r.title ?? r.description ?? "").trim();
                        if (!title) return null;
                        return {
                            auditId,
                            channel: (r.channel ?? "general").toLowerCase(),
                            title: title.slice(0, 200),
                            status: ChecklistStatus.OPEN,
                        };
                    })
                    .filter((x): x is NonNullable<typeof x> => x !== null);

                if (seedData.length > 0) {
                    await prisma.checklistItem.createMany({ data: seedData });
                    items = await prisma.checklistItem.findMany({
                        where: { auditId },
                        orderBy: { createdAt: "asc" },
                    });
                }
            }
        }

        res.json({ items });
    } catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to load checklist",
        });
    }
});

phase3Router.patch(
    "/audits/:id/checklist/:itemId",
    requireRole("ADMIN", "MEMBER"),
    async (req: Request, res: Response) => {
        try {
            const auditId = String(req.params.id ?? "").trim();
            const itemId = String(req.params.itemId ?? "").trim();
            const status = req.body?.status as ChecklistStatus | undefined;

            if (!status || !Object.values(ChecklistStatus).includes(status)) {
                res.status(400).json({ error: "Invalid checklist status" });
                return;
            }

            const existing = await prisma.checklistItem.findFirst({
                where: { id: itemId, auditId },
            });
            if (!existing) {
                res.status(404).json({ error: "Checklist item not found" });
                return;
            }

            const item = await prisma.checklistItem.update({
                where: { id: itemId },
                data: { status },
            });
            res.json({ item });
        } catch (err) {
            res.status(500).json({
                error: err instanceof Error ? err.message : "Failed to update checklist item",
            });
        }
    }
);

phase3Router.get("/clients", async (req: Request, res: Response) => {
    try {
        const clients = await prisma.client.findMany({
            where: { userId: getUserId(req) },
            orderBy: { createdAt: "desc" },
        });
        res.json({ clients });
    } catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to fetch clients",
        });
    }
});

phase3Router.post(
    "/clients",
    requireRole("ADMIN", "MEMBER"),
    async (req: Request, res: Response) => {
        try {
            const normalized = normalizeClientInput(req.body ?? {});
            const client = await prisma.client.create({
                data: {
                    userId: getUserId(req),
                    name: normalized.name,
                    notes: normalized.notes,
                    tags: normalized.tags,
                    defaultTargets: normalized.defaultTargets,
                    competitors: normalized.competitors,
                },
            });
            res.status(201).json({ client });
        } catch (err) {
            res.status(400).json({
                error: err instanceof Error ? err.message : "Invalid client payload",
            });
        }
    }
);

phase3Router.get("/schedules", async (req: Request, res: Response) => {
    try {
        const schedules = await prisma.auditSchedule.findMany({
            where: { client: { userId: getUserId(req) } },
            orderBy: { createdAt: "desc" },
        });
        res.json({ schedules });
    } catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to fetch schedules",
        });
    }
});

phase3Router.post(
    "/schedules",
    requireRole("ADMIN", "MEMBER"),
    async (req: Request, res: Response) => {
        try {
            const clientId = String(req.body?.clientId ?? "").trim();
            const timezone = String(req.body?.timezone ?? "UTC").trim() || "UTC";
            const { prismaFreq, helperFreq } = toPrismaFrequency(req.body?.frequency);

            if (!clientId) {
                res.status(400).json({ error: "clientId is required" });
                return;
            }

            const client = await prisma.client.findFirst({
                where: { id: clientId, userId: getUserId(req) },
                select: { id: true },
            });
            if (!client) {
                res.status(404).json({ error: "Client not found" });
                return;
            }

            const cronExpression = resolveCronExpression({
                frequency: helperFreq,
                cronExpression: req.body?.cronExpression,
            });

            const schedule = await prisma.auditSchedule.create({
                data: {
                    clientId,
                    frequency: prismaFreq,
                    cronExpression,
                    timezone,
                    paused: Boolean(req.body?.paused ?? false),
                },
            });
            res.status(201).json({ schedule });
        } catch (err) {
            res.status(400).json({
                error: err instanceof Error ? err.message : "Invalid schedule payload",
            });
        }
    }
);

phase3Router.get("/notifications", async (req: Request, res: Response) => {
    try {
        const items = await prisma.notification.findMany({
            where: { userId: getUserId(req) },
            orderBy: { createdAt: "desc" },
            take: 50,
        });
        res.json({ items });
    } catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to fetch notifications",
        });
    }
});

phase3Router.patch("/notifications/:id/read", async (req: Request, res: Response) => {
    try {
        const id = String(req.params.id ?? "").trim();
        const existing = await prisma.notification.findFirst({
            where: { id, userId: getUserId(req) },
        });
        if (!existing) {
            res.status(404).json({ error: "Notification not found" });
            return;
        }

        const item = await prisma.notification.update({
            where: { id },
            data: { read: true },
        });
        res.json({ item });
    } catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to update notification",
        });
    }
});

phase3Router.post("/notifications/read-all", async (req: Request, res: Response) => {
    try {
        const userId = getUserId(req);
        await prisma.notification.updateMany({
            where: { userId, read: false },
            data: { read: true },
        });
        const items = await prisma.notification.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            take: 50,
        });
        res.json({ items });
    } catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to mark notifications read",
        });
    }
});
