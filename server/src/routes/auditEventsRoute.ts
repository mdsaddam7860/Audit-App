import { Router, type Request, type Response } from "express";
import { redis } from "../config/redis.js";
import { logger } from "../config/logger.js";
import { prisma } from "../config/db.js";
import {
  getAuditChannelKey,
  getEventsAfter,
  isTerminalAuditEvent,
  type AuditProgressEvent,
} from "../events/auditEvents.js";



const HEARTBEAT_MS = 15_000;

function writeSseEvent(res: Response, event: AuditProgressEvent): void {
  res.write(`id: ${event.id}\n`);
  res.write(`event: ${event.type}\n`);
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

function getAuthenticatedUser(req: Request): { id: string; role?: string } | null {
  const user = (req as Request & { user?: { id: string; role?: string } }).user;
  return user?.id ? user : null;
}

export function createAuditEventsRouter(): Router {
  const router = Router();

  router.get("/audits/:id/events", async (req: Request, res: Response) => {
    const user = getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    const auditId = String(req.params.id ?? "").trim();
    if (!auditId) {
      res.status(400).json({ error: "Missing audit ID" });
      return;
    }

    const audit = await prisma.audit.findUnique({
      where: { id: auditId },
      select: { id: true, userId: true, status: true },
    });

    if (!audit) {
      res.status(404).json({ error: "Audit not found" });
      return;
    }

    const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
    if (!isAdmin && audit.userId !== user.id) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const lastEventId =
      (typeof req.header("Last-Event-ID") === "string" ? req.header("Last-Event-ID") : undefined) ??
      (typeof req.query.lastEventId === "string" ? req.query.lastEventId : undefined);

    const subscriber = redis.duplicate();
    let closed = false;
    let heartbeatTimer: NodeJS.Timeout | null = null;

    const cleanup = async () => {
      if (closed) return;
      closed = true;
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      try {
        await subscriber.unsubscribe(getAuditChannelKey(auditId));
      } catch {
        // ignore unsubscribe errors on close
      }
      try {
        subscriber.disconnect();
      } catch {
        // ignore disconnect errors
      }
      if (!res.writableEnded) {
        res.end();
      }
    };

    req.on("close", () => {
      void cleanup();
    });

    try {
      const missed = await getEventsAfter(auditId, lastEventId);
      let sawTerminal = false;

      for (const evt of missed) {
        writeSseEvent(res, evt);
        if (isTerminalAuditEvent(evt.type)) {
          sawTerminal = true;
        }
      }

      if (sawTerminal || ["DONE", "FAILED", "CANCELLED"].includes(String(audit.status))) {
        await cleanup();
        return;
      }

      await subscriber.subscribe(getAuditChannelKey(auditId));
      subscriber.on("message", (_channel, message) => {
        if (closed) return;
        try {
          const evt = JSON.parse(message) as AuditProgressEvent;
          writeSseEvent(res, evt);
          if (isTerminalAuditEvent(evt.type)) {
            void cleanup();
          }
        } catch (err) {
          logger.warn("Malformed SSE event payload", { auditId, err: String(err) });
        }
      });

      heartbeatTimer = setInterval(() => {
        if (closed || res.writableEnded) return;
        res.write(`: heartbeat ${Date.now()}\n\n`);
      }, HEARTBEAT_MS);
    } catch (err) {
      logger.error("SSE stream error", { auditId, err: String(err) });
      await cleanup();
    }
  });

  return router;
}
