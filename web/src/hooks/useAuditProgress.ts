"use client";

import { useEffect, useRef, useState } from "react";

const RAW_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:4000/api"
).replace(/\/+$/, "");
const API_BASE = RAW_BASE.endsWith("/api") ? RAW_BASE : `${RAW_BASE}/api`;

export type AuditStep =
  | "queued"
  | "loading_page"
  | "screenshot"
  | "ai_analysis"
  | "scoring"
  | "done"
  | "failed";

export interface AuditProgressItem {
  id: string;
  auditId: string;
  type:
    | "channel_started"
    | "channel_progress"
    | "channel_done"
    | "channel_failed"
    | "audit_done"
    | "audit_failed"
    | "audit_cancelled";
  channel?: string;
  step?: AuditStep;
  percent?: number;
  message: string;
  timestamp: string;
}

export interface ChannelState {
  channel: string;
  step: AuditStep;
  percent: number;
  message: string;
  error?: string;
}

export interface UseAuditProgressResult {
  events: AuditProgressItem[];
  channels: Record<string, ChannelState>;
  status: "CONNECTING" | "LIVE" | "POLLING" | "DONE" | "FAILED" | "CANCELLED" | "UNREACHABLE";
  percent: number;
  elapsedSeconds: number;
  lastError: string | null;
}

const TERMINAL_TYPES = new Set(["audit_done", "audit_failed", "audit_cancelled"]);

export function useAuditProgress(auditId: string, apiBaseUrl = ""): UseAuditProgressResult {
  const [events, setEvents] = useState<AuditProgressItem[]>([]);
  const [channels, setChannels] = useState<Record<string, ChannelState>>({});
  const [status, setStatus] = useState<UseAuditProgressResult["status"]>("CONNECTING");
  const [percent, setPercent] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const startedAtRef = useRef<number | null>(null);
  const terminalRef = useRef<boolean>(false);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!terminalRef.current) {
        const startedAt = startedAtRef.current ?? Date.now();
        startedAtRef.current = startedAt;
        setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!auditId) return;

    let es: EventSource | null = null;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let pollDelayMs = 2000;
    let disposed = false;
    terminalRef.current = false;

    const applyEvent = (evt: AuditProgressItem) => {
      setEvents((prev) => {
        if (prev.some((e) => e.id === evt.id)) return prev;
        return [...prev, evt];
      });

      if (typeof evt.percent === "number") {
        setPercent(evt.percent);
      }

      if (evt.channel) {
        const chKey = evt.channel.toLowerCase();
        setChannels((prev) => ({
          ...prev,
          [chKey]: {
            channel: chKey,
            step:
              evt.step ??
              (evt.type === "channel_done"
                ? "done"
                : evt.type === "channel_failed"
                  ? "failed"
                  : "loading_page"),
            percent: evt.percent ?? prev[chKey]?.percent ?? 0,
            message: evt.message,
            error: evt.type === "channel_failed" ? evt.message : undefined,
          },
        }));
      }

      if (evt.type === "audit_done") {
        terminalRef.current = true;
        setPercent(100);
        setStatus("DONE");
      } else if (evt.type === "audit_failed") {
        terminalRef.current = true;
        setLastError(evt.message);
        setStatus("FAILED");
      } else if (evt.type === "audit_cancelled") {
        terminalRef.current = true;
        setStatus("CANCELLED");
      }
    };

    const startPolling = () => {
      if (disposed || terminalRef.current) return;
      setStatus("POLLING");

      const tick = async () => {
        if (disposed || terminalRef.current) return;
        try {
          const base = (apiBaseUrl || API_BASE).replace(/\/+$/, "");
          const res = await fetch(`${base}/audits/${encodeURIComponent(auditId)}`, {
            credentials: "include",
          });

          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const data = (await res.json()) as { status?: string; overallScore?: number };
          const st = String(data.status ?? "").toUpperCase();
          if (st === "DONE") {
            terminalRef.current = true;
            setPercent(100);
            setStatus("DONE");
            return;
          }
          if (st === "FAILED") {
            terminalRef.current = true;
            setStatus("FAILED");
            return;
          }
          if (st === "CANCELLED") {
            terminalRef.current = true;
            setStatus("CANCELLED");
            return;
          }
          pollDelayMs = 2500;
        } catch (err) {
          setStatus("UNREACHABLE");
          setLastError(err instanceof Error ? err.message : "Backend unreachable");
          pollDelayMs = Math.min(15_000, pollDelayMs * 1.5);
        }
        pollTimer = setTimeout(tick, pollDelayMs);
      };

      pollTimer = setTimeout(tick, pollDelayMs);
    };

    try {
      const base = (apiBaseUrl || API_BASE).replace(/\/+$/, "");
      es = new EventSource(`${base}/audits/${encodeURIComponent(auditId)}/events`, {
        withCredentials: true,
      });

      es.onopen = () => {
        if (!disposed && !terminalRef.current) {
          setStatus("LIVE");
          setLastError(null);
        }
      };

      const eventTypes: AuditProgressItem["type"][] = [
        "channel_started",
        "channel_progress",
        "channel_done",
        "channel_failed",
        "audit_done",
        "audit_failed",
        "audit_cancelled",
      ];

      for (const type of eventTypes) {
        es.addEventListener(type, (rawEvent) => {
          if (disposed) return;
          try {
            const parsed = JSON.parse((rawEvent as MessageEvent).data) as AuditProgressItem;
            applyEvent(parsed);
            if (TERMINAL_TYPES.has(parsed.type)) {
              es?.close();
            }
          } catch {
            // ignore malformed frame
          }
        });
      }

      es.onerror = () => {
        if (disposed || terminalRef.current) return;
        es?.close();
        es = null;
        startPolling();
      };
    } catch {
      startPolling();
    }

    return () => {
      disposed = true;
      es?.close();
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [auditId, apiBaseUrl]);

  return { events, channels, status, percent, elapsedSeconds, lastError };
}
