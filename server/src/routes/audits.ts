import { Router } from "express";
import Redis from "ioredis";
import { z } from "zod";
import { prisma } from "../config/db.js";
import { env } from "../config/env.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { checkAuditRateLimit } from "../lib/rateLimit.js";
import { getPrivateObjectBuffer, uploadPrivateObject } from "../lib/storage.js";
import { logActivity } from "../lib/activity.js";
import { auditQueue } from "../queue/auditQueue.js";
import { publishAuditEvent } from "../events/auditEvents.js";
import { renderPdfFromStoredResult } from "../auditors/unifiedOrchestrator.js";
import { logger } from "../config/logger.js";
import {
  fetchEnginePdf,
  isSafeEnginePdfFilename,
  isUnifiedEngineConfigured,
} from "../auditors/unifiedEngineClient.js";
import { validateExternalUrl } from "../security/ssrf.js";






export const auditsRouter = Router();
auditsRouter.use(requireAuth);

const channelField = z
  .string()
  .trim()
  .max(2048)
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));


const aiConfigSchema = z.object({
  aiProvider: z.enum(["gemini", "openai", "anthropic"]).default("gemini"),
  aiModel: z.string().trim().min(1).default(env.GEMINI_MODEL),
  apiKey: z.string().trim().optional(),
});

const createAuditSchema = aiConfigSchema
  .extend({
    type: z.enum(["UNIFIED", "SINGLE"]).default("UNIFIED"),
    website: channelField,
    instagram: channelField,
    facebook: channelField,
    gmb: channelField,
    youtube: channelField,
    linkedin: channelField,
  })
  .refine(
    (d) => Boolean(d.website || d.instagram || d.facebook || d.gmb || d.youtube || d.linkedin),
    {
      message: "Provide at least one channel (Website, Instagram, Facebook, GMB, YouTube, or LinkedIn).",
    }
  );

auditsRouter.get("/", async (req, res) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
  const q = String(req.query.q || "").trim().toLowerCase();

  const [rows, total] = await Promise.all([
    prisma.audit.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
    prisma.audit.count({ where: { deletedAt: null } }),
  ]);

  const items = q ? rows.filter((r) => JSON.stringify(r.inputs).toLowerCase().includes(q)) : rows;
  res.json({ items, page, limit, total, totalPages: Math.ceil(total / limit) });
});

auditsRouter.post("/", requireRole("ADMIN", "MEMBER"), async (req, res) => {

  const CHANNEL_KEYS = ["website", "instagram", "facebook", "gmb", "youtube", "linkedin"] as const;

  const channelTargets: Record<string, string> = {};
  for (const key of CHANNEL_KEYS) {
    const val = req.body?.[key];
    if (typeof val === "string" && val.trim()) {
      channelTargets[key] = val.trim();
    }
  }

  for (const [channel, rawTarget] of Object.entries(channelTargets)) {
    if (/^https?:\/\//i.test(rawTarget)) {
      const check = await validateExternalUrl(rawTarget);
      if (!check.ok) {
        return res.status(400).json({
          error: `Invalid ${channel} target blocked by SSRF policy: ${check.reason ?? "blocked"}`,
        });
      }
    }
  }

  const rl = await checkAuditRateLimit(req.user!.id, req.ip || "unknown");
  if (!rl.ok) {
    res.status(429).json({ error: rl.reason });
    return;
  }

  const parsed = createAuditSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid input" });
    return;
  }

  const { type, aiProvider, aiModel, apiKey, ...inputs } = parsed.data;
  const audit = await prisma.audit.create({
    data: { userId: req.user!.id, type, inputs, status: "QUEUED" },
  });

  await auditQueue.add("run-audit", {
    auditId: audit.id,
    userId: req.user!.id,
    inputs,
    aiConfig: { provider: aiProvider, model: aiModel, apiKey },
  });

  await logActivity({
    userId: req.user!.id,
    action: "AUDIT_STARTED",
    resourceType: "Audit",
    resourceId: audit.id,
    ip: req.ip,
    userAgent: req.get("user-agent"),
    metadata: { type, inputs, aiProvider, aiModel },
  });

  res.status(202).json({ id: audit.id, status: audit.status });
});

auditsRouter.post("/:id/reaudit", requireRole("ADMIN", "MEMBER"), async (req, res) => {
  const rl = await checkAuditRateLimit(req.user!.id, req.ip || "unknown");
  if (!rl.ok) {
    res.status(429).json({ error: rl.reason });
    return;
  }

  const id = String(req.params.id);
  const existing = await prisma.audit.findFirst({
    where: { id, deletedAt: null },
  });

  if (!existing) {
    res.status(404).json({ error: "Original audit not found" });
    return;
  }

  const aiParsed = aiConfigSchema.safeParse(req.body || {});
  const ai = aiParsed.success
    ? aiParsed.data
    : { aiProvider: "gemini" as const, aiModel: env.GEMINI_MODEL, apiKey: undefined };

  const newAudit = await prisma.audit.create({
    data: {
      userId: req.user!.id,
      type: existing.type,
      inputs: existing.inputs as object,
      status: "QUEUED",
    },
  });

  await auditQueue.add("run-audit", {
    auditId: newAudit.id,
    userId: req.user!.id,
    inputs: existing.inputs as Record<string, string | undefined>,
    aiConfig: { provider: ai.aiProvider, model: ai.aiModel, apiKey: ai.apiKey },
  });

  await logActivity({
    userId: req.user!.id,
    action: "AUDIT_REAUDITED",
    resourceType: "Audit",
    resourceId: newAudit.id,
    ip: req.ip,
    metadata: { originalAuditId: existing.id, provider: ai.aiProvider, model: ai.aiModel },
  });

  res.status(202).json({ id: newAudit.id, status: newAudit.status });
});

auditsRouter.get("/:id", async (req, res) => {
  const audit = await prisma.audit.findFirst({
    where: { id: req.params.id, deletedAt: null },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  if (!audit) {
    res.status(404).json({ error: "Audit not found" });
    return;
  }
  await logActivity({
    userId: req.user!.id,
    action: "REPORT_VIEWED",
    resourceType: "Audit",
    resourceId: audit.id,
    ip: req.ip,
  });
  res.json(audit);
});

auditsRouter.delete("/:id", async (req, res) => {
  const audit = await prisma.audit.findFirst({ where: { id: req.params.id, deletedAt: null } });
  if (!audit) {
    res.status(404).json({ error: "Audit not found" });
    return;
  }
  if (req.user!.role !== "ADMIN" && audit.userId !== req.user!.id) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  await prisma.audit.update({ where: { id: audit.id }, data: { deletedAt: new Date() } });
  await logActivity({
    userId: req.user!.id,
    action: "AUDIT_DELETED",
    resourceType: "Audit",
    resourceId: audit.id,
    ip: req.ip,
  });
  res.json({ ok: true });
});

auditsRouter.get("/:id/events", async (req, res) => {
  const audit = await prisma.audit.findFirst({ where: { id: req.params.id, deletedAt: null } });
  if (!audit) {
    res.status(404).json({ error: "Audit not found" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  if (audit.status === "DONE" || audit.status === "FAILED") {
    res.write(
      `data: ${JSON.stringify({
        auditId: audit.id,
        percent: 100,
        message: audit.status === "DONE" ? "Audit complete!" : audit.errorMessage || "Failed",
        status: audit.status,
      })}\n\n`
    );
    res.end();
    return;
  }

  const sub = new Redis(env.REDIS_URL);
  await sub.subscribe(`audit:progress:${audit.id}`);

  const heartbeat = setInterval(() => res.write(": keepalive\n\n"), 15000);

  sub.on("message", (_ch, msg) => {
    res.write(`data: ${msg}\n\n`);
    try {
      const parsed = JSON.parse(msg);
      if (parsed.status === "DONE" || parsed.status === "FAILED") {
        clearInterval(heartbeat);
        sub.disconnect();
        res.end();
      }
    } catch {
      // ignore
    }
  });

  req.on("close", () => {
    clearInterval(heartbeat);
    sub.disconnect();
  });
});

/**
 * Serves the audit's PDF (the Unified 10-section report for unified audits).
 * Bytes are streamed from private storage. If the PDF could not be copied into
 * storage when the audit finished, it is pulled from the unified engine on
 * demand and cached back into storage.
 */
auditsRouter.get("/:id/pdf", async (req, res) => {
  try {
    const audit = await prisma.audit.findFirst({ where: { id: req.params.id, deletedAt: null } });
    if (!audit || audit.status !== "DONE") {
      res.status(404).json({ error: "PDF not available" });
      return;
    }

    let buffer: Buffer | null = null;

    if (audit.pdfKey) {
      try {
        buffer = (await getPrivateObjectBuffer(audit.pdfKey)).buffer;
      } catch (err) {
        logger.warn("Stored PDF unreadable; trying unified engine", { auditId: audit.id, err: String(err) });
      }
    }

    if (!buffer && (audit.resultJson as Record<string, unknown> | null)?.engine === "unified-4-channel") {
      try {
        buffer = await renderPdfFromStoredResult({
          auditId: audit.id,
          resultJson: audit.resultJson,
          overallScore: audit.overallScore,
        });
        if (buffer) {
          const key = `audits/${audit.id}/report.pdf`;
          await uploadPrivateObject(key, buffer, "application/pdf");
          await prisma.audit.update({ where: { id: audit.id }, data: { pdfKey: key } });
        }
      } catch (err) {
        logger.error("Could not render PDF from stored result", { auditId: audit.id, err: String(err) });
        buffer = null;
      }
    }

    if (!buffer && isUnifiedEngineConfigured()) {
      const result = (audit.resultJson ?? {}) as Record<string, unknown>;
      const filename = result.pdf_filename;
      if (isSafeEnginePdfFilename(filename)) {
        try {
          buffer = await fetchEnginePdf(filename);
          const key = `audits/${audit.id}/report.pdf`;
          await uploadPrivateObject(key, buffer, "application/pdf");
          if (audit.pdfKey !== key) {
            await prisma.audit.update({ where: { id: audit.id }, data: { pdfKey: key } });
          }
        } catch (err) {
          logger.error("Could not retrieve PDF from unified engine", { auditId: audit.id, err: String(err) });
          buffer = null;
        }
      }
    }

    if (!buffer) {
      res.status(404).json({ error: "PDF not available" });
      return;
    }

    await logActivity({
      userId: req.user!.id,
      action: "PDF_DOWNLOADED",
      resourceType: "Audit",
      resourceId: audit.id,
      ip: req.ip,
    });

    const result = (audit.resultJson ?? {}) as Record<string, unknown>;
    const prefix = result.engine === "unified-4-channel" ? "visionaudit-unified-audit" : "visionaudit";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", String(buffer.length));
    res.setHeader("Content-Disposition", `attachment; filename="${prefix}-${audit.id}.pdf"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(buffer);
  } catch (err) {
    logger.error("PDF download failed", { auditId: req.params.id, err: String(err) });
    res.status(500).json({ error: "Failed to load PDF" });
  }
});

// Stream screenshot bytes directly from S3/MinIO (fixes broken <img> cross-origin/redirect issues)
auditsRouter.get("/:id/screenshots/:file", async (req, res) => {
  const audit = await prisma.audit.findFirst({ where: { id: req.params.id, deletedAt: null } });
  if (!audit) {
    res.status(404).json({ error: "Audit not found" });
    return;
  }
  const keys = Array.isArray(audit.screenshotKeys) ? (audit.screenshotKeys as string[]) : [];
  const fullKey = `audits/${audit.id}/${req.params.file}`;
  if (!keys.includes(fullKey)) {
    res.status(404).json({ error: "Screenshot not found" });
    return;
  }
  try {
    const { buffer, contentType } = await getPrivateObjectBuffer(fullKey);
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.send(buffer);
  } catch {
    res.status(404).json({ error: "Screenshot unavailable in storage" });
  }
});


auditsRouter.post("/:id/cancel", async (req, res) => {
  const id = String(req.params.id);
  const audit = await prisma.audit.findUnique({ where: { id } });
  if (!audit) {
    return res.status(404).json({ error: "Audit not found" });
  }
  if (audit.status === "DONE" || audit.status === "FAILED") {
    return res.status(409).json({ error: `Cannot cancel audit in ${audit.status} state` });
  }

  const updated = await prisma.audit.update({
    where: { id },
    data: {
      status: "FAILED",
      errorMessage: "Cancelled by user",
    },
  });

  await publishAuditEvent(id, {
    type: "audit_cancelled",
    step: "failed",
    message: "Cancelled by user",
  }).catch(() => undefined);

  return res.json({ id: updated.id, status: updated.status, errorMessage: updated.errorMessage });
});
