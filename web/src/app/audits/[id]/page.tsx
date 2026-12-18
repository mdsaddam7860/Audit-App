"use client";

import React, { useEffect, useMemo, useState } from "react";

import { useAuditProgress } from "@/hooks/useAuditProgress";
import { apiFetch } from "@/lib/apiClient";
import { useSearchParams } from "next/navigation";
const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api"
).replace(/\/+$/, "");
const apiBase = API_BASE.endsWith("/api") ? API_BASE : `${API_BASE}/api`;

interface AuditRecord {
  id: string;
  status: "QUEUED" | "RUNNING" | "DONE" | "FAILED" | "CANCELLED" | string;
  overallScore?: number | null;
  pdfKey?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  errorMessage?: string | null;
}

const TERMINAL_STATUSES = new Set(["DONE", "FAILED", "CANCELLED"]);

export default function AuditProgressPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const searchParams = useSearchParams();
  const [auditId, setAuditId] = useState("");
  const [audit, setAudit] = useState<AuditRecord | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"cancel" | "retry" | null>(null);
  const [toast] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("toast") ===
      "started"
      ? "Audit started — streaming live progress."
      : null;
  });

  useEffect(() => {
    let active = true;
    void params.then((p) => {
      if (active) setAuditId(p.id);
    });

    return () => {
      active = false;
    };
  }, [params]);

  const progress = useAuditProgress(auditId, apiBase);

  useEffect(() => {
    if (!auditId) return;
    let active = true;

    const loadAudit = async () => {
      try {
        const record = await apiFetch<AuditRecord>(
          `/audits/${encodeURIComponent(auditId)}`
        );
        if (active) setAudit(record);
      } catch {
        // SSE/polling hook surfaces connectivity state
      }
    };

    void loadAudit();

    if (
      progress.status === "DONE" ||
      progress.status === "FAILED" ||
      progress.status === "CANCELLED"
    ) {
      void loadAudit();
    }

    return () => {
      active = false;
    };
  }, [auditId, progress.status]);

  const effectiveStatus = useMemo(() => {
    if (progress.status === "UNREACHABLE" && audit?.status) {
      return audit.status;
    }
    if (audit?.status && TERMINAL_STATUSES.has(audit.status)) {
      return audit.status;
    }
    return progress.status;
  }, [audit?.status, progress.status]);

  const isTerminal = TERMINAL_STATUSES.has(effectiveStatus);

  const computedElapsedSec = (() => {
    if (audit?.startedAt && audit?.completedAt) {
      const startMs = new Date(audit.startedAt).getTime();
      const endMs = new Date(audit.completedAt).getTime();
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
        return Math.round((endMs - startMs) / 1000);
      }
    }
    return progress.elapsedSeconds;
  })();

  const canDownloadPdf =
    effectiveStatus === "DONE" &&
    (audit?.pdfKey === undefined || Boolean(audit?.pdfKey));
  const pdfHref = `${apiBase}/audits/${encodeURIComponent(auditId)}/pdf`;

  async function handleCancel() {
    if (!auditId || isTerminal) return;
    setBusyAction("cancel");
    setActionError(null);
    setActionMessage(null);
    try {
      await apiFetch(`/audits/${encodeURIComponent(auditId)}/cancel`, {
        method: "POST",
      });
      setActionMessage("Cancellation requested.");
      const updated = await apiFetch<AuditRecord>(
        `/audits/${encodeURIComponent(auditId)}`
      );
      setAudit(updated);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to cancel audit."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRetryFailed() {
    if (!auditId || isTerminal) return;
    setBusyAction("retry");
    setActionError(null);
    setActionMessage(null);
    try {
      await apiFetch(`/audits/${encodeURIComponent(auditId)}/retry-failed`, {
        method: "POST",
      });
      setActionMessage("Retrying failed channels.");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to retry failed channels."
      );
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <main className="mx-auto max-w-4xl p-6 text-slate-100 space-y-5">
      {toast && (
        <div
          role="status"
          className="rounded border border-teal-700 bg-teal-950/60 px-4 py-2 text-xs text-teal-200"
        >
          {toast}
        </div>
      )}

      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Audit Progress</h1>
          <p className="font-mono text-xs text-slate-400 tabular-nums">
            {auditId} · Status: {effectiveStatus} · Elapsed:{" "}
            {computedElapsedSec}s
            {typeof audit?.overallScore === "number"
              ? ` · Score: ${audit.overallScore}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canDownloadPdf && auditId && (
            <a
              href={pdfHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded border border-teal-700 bg-teal-950/50 px-3 py-1.5 text-xs font-medium text-teal-200 hover:bg-teal-900/60"
            >
              Download PDF
            </a>
          )}

          {!isTerminal && (
            <>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleRetryFailed()}
                className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-900 disabled:opacity-40"
              >
                {busyAction === "retry"
                  ? "Retrying..."
                  : "Retry failed channels"}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleCancel()}
                className="rounded border border-rose-800 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-950 disabled:opacity-40"
              >
                {busyAction === "cancel" ? "Cancelling..." : "Cancel"}
              </button>
            </>
          )}
        </div>
      </header>

      {progress.status === "UNREACHABLE" && !isTerminal && (
        <div
          role="alert"
          className="rounded border border-amber-700 bg-amber-950/50 p-3 text-xs text-amber-200"
        >
          Backend unreachable. Retrying with backoff...{" "}
          {progress.lastError ?? ""}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded border border-rose-800 bg-rose-950/50 p-3 text-xs text-rose-200"
        >
          {actionError}
        </div>
      )}

      {actionMessage && (
        <div className="text-xs text-slate-300">{actionMessage}</div>
      )}

      <div className="rounded-lg border border-slate-800 bg-slate-950 p-4">
        <div className="mb-2 flex justify-between text-xs text-slate-300 font-mono tabular-nums">
          <span>Overall Progress</span>
          <span>
            {isTerminal && effectiveStatus === "DONE" ? 100 : progress.percent}%
          </span>
        </div>
        <div className="h-2 w-full rounded bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-teal-500 transition-all"
            style={{
              width: `${
                isTerminal && effectiveStatus === "DONE"
                  ? 100
                  : progress.percent
              }%`,
            }}
          />
        </div>
      </div>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {Object.values(progress.channels).map((ch) => (
          <div
            key={ch.channel}
            className="rounded-lg border border-slate-800 bg-slate-950 p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold uppercase text-white">
                {ch.channel}
              </span>
              <span className="font-mono text-xs text-teal-300">{ch.step}</span>
            </div>
            <p className="mt-1 text-xs text-slate-400">{ch.message}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
