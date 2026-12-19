import { Router, type Request, type Response } from "express";
import crypto from "node:crypto";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { prisma } from "../config/db.js";
import { normalizeClientInput, type NormalizedClient } from "../phase3/clients.js";
import { resolveCronExpression, type ScheduleFrequency } from "../phase3/schedules.js";
import { generateOpaqueToken, hashToken, verifyTokenHash } from "../phase3/shareLinks.js";
import type { ChecklistItem, ChecklistStatus } from "../phase3/checklist.js";

export const phase3Router = Router();

interface StoredClient extends NormalizedClient {
    id: string;
    createdAt: string;
}

interface StoredSchedule {
    id: string;
    clientId: string;
    frequency: ScheduleFrequency;
    cronExpression: string;
    timezone: string;
    paused: boolean;
    lastRunAt: string | null;
    createdAt: string;
}

interface StoredShareLink {
    auditId: string;
    tokenHash: string;
    prefix: string;
    expiresAt: string;
    createdAt: string;
}

interface StoredNotification {
    id: string;
    userId: string;
    title?: string;
    message: string;
    read: boolean;
    createdAt: string;
}

// Temporary in-memory stores until Prisma models are added.
const clientsStore = new Map<string, StoredClient>();
const schedulesStore = new Map<string, StoredSchedule>();
const shareLinksStore = new Map<string, StoredShareLink>(); // keyed by tokenHash
const checklistsStore = new Map<string, ChecklistItem[]>(); // keyed by auditId
const notificationsStore = new Map<string, StoredNotification[]>(); // keyed by userId

function getUserId(req: Request): string {
    const user = (req as Request & { user?: { id?: string } }).user;
    return user?.id ?? "unknown";
}

function getWebBaseUrl(): string {
    return (
        process.env.WEB_APP_URL ??
        process.env.FRONTEND_URL ??
        "http://localhost:3000"
    ).replace(/\/+$/, "");
}

function getOrSeedChecklist(auditId: string, resultJson: unknown): ChecklistItem[] {
    const existing = checklistsStore.get(auditId);
    if (existing) return existing;

    const seeded: ChecklistItem[] = [];
    if (resultJson && typeof resultJson === "object") {
        const maybeRecs = (resultJson as { recommendations?: unknown[] }).recommendations;
        if (Array.isArray(maybeRecs)) {
            for (const rec of maybeRecs.slice(0, 25)) {
                if (rec && typeof rec === "object") {
                    const r = rec as { channel?: string; title?: string; description?: string };
                    const title = (r.title ?? r.description ?? "").trim();
                    if (title) {
                        seeded.push({
                            id: crypto.randomUUID(),
                            channel: (r.channel ?? "general").toLowerCase(),
                            title: title.slice(0, 200),
                            status: "OPEN",
                        });
                    }
                }
            }
        }
    }

    checklistsStore.set(auditId, seeded);
    return seeded;
}

// ---------------------------------------------------------------------------
// Public read-only share viewer (NO requireAuth)
// ---------------------------------------------------------------------------
phase3Router.get("/share/:token", async (req: Request, res: Response) => {
    try {
        const rawToken = String(req.params.token ?? "").trim();
        if (!rawToken) {
            res.status(400).json({ error: "Share token is required" });
            return;
        }

        const hash = hashToken(rawToken);
        const link = shareLinksStore.get(hash);
        if (!link || !verifyTokenHash(rawToken, link.tokenHash)) {
            res.status(404).json({ error: "Share link not found or expired" });
            return;
        }

        if (new Date(link.expiresAt).getTime() < Date.now()) {
            shareLinksStore.delete(hash);
            res.status(410).json({ error: "Share link has expired" });
            return;
        }

        const audit = await prisma.audit.findFirst({
            where: { id: link.auditId, deletedAt: null },
            select: {
                id: true,
                status: true,
                overallScore: true,
                completedAt: true,
                inputs: true,
                resultJson: true,
            },
        });

        if (!audit) {
            res.status(404).json({ error: "Audit not found" });
            return;
        }

        const inputs = (audit.inputs ?? {}) as Record<string, unknown>;
        const result = (audit.resultJson ?? {}) as Record<string, unknown>;

        res.json({
            id: audit.id,
            businessName:
                typeof inputs.businessName === "string" ? inputs.businessName : undefined,
            status: audit.status,
            overallScore: audit.overallScore,
            completedAt: audit.completedAt?.toISOString() ?? null,
            summary: typeof result.summary === "string" ? result.summary : null,
        });
    } catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to load shared audit",
        });
    }
});

// ---------------------------------------------------------------------------
// Authenticated Phase 3 routes
// ---------------------------------------------------------------------------
phase3Router.use(requireAuth);

// GET /api/audits/compare?ids=id1,id2
phase3Router.get("/audits/compare", async (req: Request, res: Response) => {
    try {
        const rawIds = String(req.query.ids ?? "");
        const ids = Array.from(
            new Set(
                rawIds
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
            )
        ).slice(0, 5);

        if (ids.length === 0) {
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

// POST /api/audits/:id/share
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
            const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

            shareLinksStore.set(tokenHash, {
                auditId,
                tokenHash,
                prefix,
                expiresAt,
                createdAt: new Date().toISOString(),
            });

            res.status(201).json({
                url: `${getWebBaseUrl()}/share/${rawToken}`,
                token: rawToken,
                expiresAt,
            });
        } catch (err) {
            res.status(500).json({
                error: err instanceof Error ? err.message : "Failed to create share link",
            });
        }
    }
);

// GET /api/audits/:id/checklist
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

        const items = getOrSeedChecklist(auditId, audit.resultJson);
        res.json({ items });
    } catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to load checklist",
        });
    }
});

// PATCH /api/audits/:id/checklist/:itemId
phase3Router.patch(
    "/audits/:id/checklist/:itemId",
    requireRole("ADMIN", "MEMBER"),
    async (req: Request, res: Response) => {
        const auditId = String(req.params.id ?? "").trim();
        const itemId = String(req.params.itemId ?? "").trim();
        const status = req.body?.status as ChecklistStatus | undefined;
        const validStatuses: ChecklistStatus[] = [
            "OPEN",
            "IN_PROGRESS",
            "DONE",
            "DISMISSED",
        ];

        if (!status || !validStatuses.includes(status)) {
            res.status(400).json({ error: "Invalid checklist status" });
            return;
        }

        const items = checklistsStore.get(auditId) ?? [];
        const target = items.find((item) => item.id === itemId);
        if (!target) {
            res.status(404).json({ error: "Checklist item not found" });
            return;
        }

        target.status = status;
        res.json({ item: target });
    }
);

// GET /api/clients
phase3Router.get("/clients", (_req: Request, res: Response) => {
    res.json({ clients: Array.from(clientsStore.values()) });
});

// POST /api/clients
phase3Router.post(
    "/clients",
    requireRole("ADMIN", "MEMBER"),
    (req: Request, res: Response) => {
        try {
            const normalized = normalizeClientInput(req.body ?? {});
            const client: StoredClient = {
                id: crypto.randomUUID(),
                ...normalized,
                createdAt: new Date().toISOString(),
            };
            clientsStore.set(client.id, client);
            res.status(201).json({ client });
        } catch (err) {
            res.status(400).json({
                error: err instanceof Error ? err.message : "Invalid client payload",
            });
        }
    }
);

// GET /api/schedules
phase3Router.get("/schedules", (_req: Request, res: Response) => {
    res.json({ schedules: Array.from(schedulesStore.values()) });
});

// POST /api/schedules
phase3Router.post(
    "/schedules",
    requireRole("ADMIN", "MEMBER"),
    (req: Request, res: Response) => {
        try {
            const clientId = String(req.body?.clientId ?? "").trim();
            const frequency = (req.body?.frequency ?? "weekly") as ScheduleFrequency;
            const timezone = String(req.body?.timezone ?? "UTC").trim() || "UTC";

            if (!clientId) {
                res.status(400).json({ error: "clientId is required" });
                return;
            }

            const cronExpression = resolveCronExpression({
                frequency,
                cronExpression: req.body?.cronExpression,
            });

            const schedule: StoredSchedule = {
                id: crypto.randomUUID(),
                clientId,
                frequency,
                cronExpression,
                timezone,
                paused: Boolean(req.body?.paused ?? false),
                lastRunAt: null,
                createdAt: new Date().toISOString(),
            };

            schedulesStore.set(schedule.id, schedule);
            res.status(201).json({ schedule });
        } catch (err) {
            res.status(400).json({
                error: err instanceof Error ? err.message : "Invalid schedule payload",
            });
        }
    }
);

// GET /api/notifications
phase3Router.get("/notifications", (req: Request, res: Response) => {
    const userId = getUserId(req);
    const items = notificationsStore.get(userId) ?? [];
    res.json({ items });
});

// PATCH /api/notifications/:id/read
phase3Router.patch("/notifications/:id/read", (req: Request, res: Response) => {
    const userId = getUserId(req);
    const id = String(req.params.id ?? "").trim();
    const items = notificationsStore.get(userId) ?? [];
    const target = items.find((n) => n.id === id);

    if (!target) {
        res.status(404).json({ error: "Notification not found" });
        return;
    }

    target.read = true;
    res.json({ item: target });
});

// POST /api/notifications/read-all
phase3Router.post("/notifications/read-all", (req: Request, res: Response) => {
    const userId = getUserId(req);
    const items = notificationsStore.get(userId) ?? [];
    for (const item of items) {
        item.read = true;
    }
    res.json({ items });
});
