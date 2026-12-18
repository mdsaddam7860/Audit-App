import { redis } from "../config/redis.js";

export type AuditEventType =
  | "channel_started"
  | "channel_progress"
  | "channel_done"
  | "channel_failed"
  | "audit_done"
  | "audit_failed"
  | "audit_cancelled";

export interface AuditProgressEvent {
  id: string;
  auditId: string;
  type: AuditEventType;
  channel?: string;
  step?: "queued" | "loading_page" | "screenshot" | "ai_analysis" | "scoring" | "done" | "failed";
  percent?: number;
  message: string;
  timestamp: string;
  meta?: Record<string, unknown>;
}

const STREAM_TTL_SECONDS = 60 * 60 * 6; // 6 hours
const MAX_HISTORY_EVENTS = 200;

export function getAuditChannelKey(auditId: string): string {
  return `audit:progress:${auditId}`;
}

export function getAuditHistoryKey(auditId: string): string {
  return `audit:progress:history:${auditId}`;
}

export function getAuditSeqKey(auditId: string): string {
  return `audit:progress:seq:${auditId}`;
}

export function isTerminalAuditEvent(type: AuditEventType): boolean {
  return type === "audit_done" || type === "audit_failed" || type === "audit_cancelled";
}

export async function publishAuditEvent(
  auditId: string,
  input: Omit<AuditProgressEvent, "id" | "auditId" | "timestamp">
): Promise<AuditProgressEvent> {
  const seq = await redis.incr(getAuditSeqKey(auditId));
  await redis.expire(getAuditSeqKey(auditId), STREAM_TTL_SECONDS);

  const event: AuditProgressEvent = {
    id: `${auditId}:${seq}`,
    auditId,
    timestamp: new Date().toISOString(),
    ...input,
  };

  const payload = JSON.stringify(event);
  const historyKey = getAuditHistoryKey(auditId);

  await redis.rpush(historyKey, payload);
  await redis.ltrim(historyKey, -MAX_HISTORY_EVENTS, -1);
  await redis.expire(historyKey, STREAM_TTL_SECONDS);

  await redis.publish(getAuditChannelKey(auditId), payload);
  return event;
}

export function parseEventSeq(eventId: string | undefined): number {
  if (!eventId) return 0;
  const parts = eventId.split(":");
  const last = parts[parts.length - 1];
  const parsed = Number(last);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export async function getEventsAfter(
  auditId: string,
  lastEventId?: string
): Promise<AuditProgressEvent[]> {
  const rawList = await redis.lrange(getAuditHistoryKey(auditId), 0, -1);
  if (!rawList.length) return [];

  const minSeq = parseEventSeq(lastEventId);
  const events: AuditProgressEvent[] = [];

  for (const raw of rawList) {
    try {
      const parsed = JSON.parse(raw) as AuditProgressEvent;
      if (parseEventSeq(parsed.id) > minSeq) {
        events.push(parsed);
      }
    } catch {
      // skip malformed entries
    }
  }

  return events;
}
