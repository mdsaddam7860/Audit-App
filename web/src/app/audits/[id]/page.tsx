"use client";

import React, { Suspense, use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ChecklistPanel, type ChecklistRow } from "@/components/ChecklistPanel";
import { UnifiedReportView } from "@/components/unified/UnifiedReportView";
import { useAuditProgress } from "@/hooks/useAuditProgress";
import { apiFetch } from "@/lib/apiClient";
import {
  createShareLink,
  fetchChecklist,
  updateChecklistItem,
  type ShareLinkResponse,
} from "@/lib/phase3Api";
import { isUnifiedReport } from "@/lib/unifiedReport";

const API_BASE_RAW = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:4000/api"
).replace(/\/+$/, "");
const apiBase = API_BASE_RAW.endsWith("/api")
  ? API_BASE_RAW
  : `${API_BASE_RAW}/api`;

const CANCEL_MESSAGE = "Cancelled by user";
const TERMINAL_STATUSES = new Set(["DONE", "FAILED", "CANCELLED"]);

interface AuditRecord {
  id: string;
  status: "QUEUED" | "RUNNING" | "DONE" | "FAILED" | "CANCELLED" | string;
  type?: string;
  overallScore?: number | null;
  pdfKey?: string | null;
  resultJson?: unknown;
  inputs?: Record<string, unknown> | null;
  createdAt?: string | null;
  completedAt?: string | null;
  durationMs?: number | null;
  errorMessage?: string | null;
}

interface LegacyChannel {
  channel?: string;
  target?: string;
  status?: string;
  score?: number;
  summary?: string;
  errorReason?: string;
}

function LegacyReportSummary({ result }: { result: Record<string, unknown> }) {
  const channels = Array.isArray(result.channels)
    ? (result.channels as LegacyChannel[])
    : [];
  const summary =
    typeof result.summary === "string"
      ? result.summary
      : typeof result.executiveSummary === "string"
      ? result.executiveSummary
      : "";
  return (
    <section className="glass-panel space-y-3 rounded-2xl p-6">
      <h2 className="text-base font-semibold text-white">
        Audit Summary (legacy format)
      </h2>
      {summary && <p className="text-sm text-slate-200">{summary}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {channels.map((c, i) => (
          <div
            key={`${c.channel}-${i}`}
            className="rounded-xl border border-slate-800 bg-slate-950/60 p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold uppercase text-white">
                {c.channel}
              </span>
              <span className="font-mono text-xs text-teal-300">
                {c.status === "OK" && typeof c.score === "number"
                  ? `${c.score}/100`
                  : c.status}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {c.summary || c.errorReason || c.target}
            </p>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        This audit was produced before the Unified 10-section engine. Re-run it
        to get the full report.
      </p>
    </section>
  );
}

function AuditDetail({ auditId }: { auditId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startedToast = searchParams.get("toast") === "started";

  const [audit, setAudit] = useState<AuditRecord | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<
    "cancel" | "rerun" | "share" | null
  >(null);
  const [shareLink, setShareLink] = useState<ShareLinkResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const [checklist, setChecklist] = useState<ChecklistRow[]>([]);
  const [checklistLoading, setChecklistLoading] = useState(false);
  const [checklistError, setChecklistError] = useState<string | null>(null);

  const progress = useAuditProgress(auditId, apiBase);

  const fetchAudit = useCallback(
    () => apiFetch<AuditRecord>(`/audits/${encodeURIComponent(auditId)}`),
    [auditId]
  );

  const status = audit?.status ?? "LOADING";
  const isTerminal = TERMINAL_STATUSES.has(status);
  const isCancelled =
    status === "FAILED" && audit?.errorMessage === CANCEL_MESSAGE;

  // Load the record, then keep polling while it is in flight so the page stays correct even if the
  // SSE stream drops. The effect re-runs when the live stream reports a state change, which
  // triggers an immediate refresh.
  useEffect(() => {
    let active = true;
    const run = () => {
      fetchAudit()
        .then((record) => {
          if (!active) return;
          setAudit(record);
          setLoadError(null);
        })
        .catch((err: unknown) => {
          if (active)
            setLoadError(
              err instanceof Error ? err.message : "Failed to load audit."
            );
        });
    };
    run();
    const timer = isTerminal ? null : setInterval(run, 3000);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [fetchAudit, isTerminal, progress.status]);

  async function refreshAudit() {
    try {
      setAudit(await fetchAudit());
    } catch {
      // the polling effect will surface connectivity problems
    }
  }

  // Checklist is only meaningful for finished audits.
  useEffect(() => {
    if (status !== "DONE") return;
    let active = true;
    void (async () => {
      setChecklistLoading(true);
      setChecklistError(null);
      try {
        const rows = await fetchChecklist(auditId);
        if (active) setChecklist(rows);
      } catch (err) {
        if (active)
          setChecklistError(
            err instanceof Error ? err.message : "Failed to load checklist."
          );
      } finally {
        if (active) setChecklistLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [auditId, status]);

  const result =
    audit?.resultJson && typeof audit.resultJson === "object"
      ? (audit.resultJson as Record<string, unknown>)
      : null;
  const unifiedReport = result && isUnifiedReport(result) ? result : null;
  const businessName =
    (unifiedReport?.business_name && unifiedReport.business_name.trim()) ||
    (typeof audit?.inputs?.businessName === "string"
      ? audit.inputs.businessName
      : "") ||
    "";

  const canDownloadPdf =
    status === "DONE" &&
    Boolean(
      audit?.pdfKey ||
        unifiedReport ||
        (result && typeof result.pdf_filename === "string")
    );

  // const canDownloadPdf =
  //   status === "DONE" &&
  //   Boolean(
  //     audit?.pdfKey || (result && typeof result.pdf_filename === "string")
  //   );
  const pdfHref = `${apiBase}/audits/${encodeURIComponent(auditId)}/pdf`;

  const lastEventMessage = progress.events.length
    ? progress.events[progress.events.length - 1].message
    : "";
  const shownPercent = status === "DONE" ? 100 : progress.percent;

  async function handleCancel() {
    if (isTerminal) return;
    setBusyAction("cancel");
    setActionError(null);
    setActionMessage(null);
    try {
      await apiFetch(`/audits/${encodeURIComponent(auditId)}/cancel`, {
        method: "POST",
      });
      setActionMessage("Audit cancelled.");
      await refreshAudit();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to cancel audit."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRerun() {
    setBusyAction("rerun");
    setActionError(null);
    setActionMessage(null);
    try {
      const created = await apiFetch<{ id: string }>(
        `/audits/${encodeURIComponent(auditId)}/reaudit`,
        {
          method: "POST",
          body: JSON.stringify({}),
        }
      );
      router.push(`/audits/${encodeURIComponent(created.id)}?toast=started`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to re-run audit."
      );
      setBusyAction(null);
    }
  }

  async function handleGenerateShareLink() {
    setBusyAction("share");
    setActionError(null);
    setCopied(false);
    try {
      setShareLink(await createShareLink(auditId));
      setActionMessage("Shareable report link generated.");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to generate share link."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyShareLink() {
    if (!shareLink?.url) return;
    try {
      await navigator.clipboard.writeText(shareLink.url);
      setCopied(true);
    } catch {
      setActionError("Clipboard copy failed; copy the URL manually.");
    }
  }

  async function handleChecklistStatusChange(
    itemId: string,
    next: ChecklistRow["status"]
  ) {
    const previous = checklist;
    setChecklist((prev) =>
      prev.map((row) => (row.id === itemId ? { ...row, status: next } : row))
    );
    setChecklistError(null);
    try {
      await updateChecklistItem(auditId, itemId, next);
    } catch (err) {
      setChecklist(previous);
      setChecklistError(
        err instanceof Error ? err.message : "Failed to update checklist item."
      );
    }
  }

  const statusLabel = isCancelled ? "CANCELLED" : status;

  return (
    <div className="space-y-5 text-slate-100">
      {startedToast && !isTerminal && (
        <div
          role="status"
          className="rounded border border-teal-700 bg-teal-950/60 px-4 py-2 text-xs text-teal-200"
        >
          Audit started — streaming live progress.
        </div>
      )}

      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-white">
            {unifiedReport?.report_title || "Digital Presence Audit"}
            {businessName ? (
              <span className="text-slate-400"> · {businessName}</span>
            ) : null}
          </h1>
          <p className="font-mono text-xs tabular-nums text-slate-400">
            {auditId} · Status: {statusLabel}
            {typeof audit?.overallScore === "number"
              ? ` · Score: ${audit.overallScore}/100`
              : ""}
            {status === "DONE" && audit?.durationMs
              ? ` · Duration: ${Math.round(audit.durationMs / 1000)}s`
              : !isTerminal
              ? ` · Elapsed: ${progress.elapsedSeconds}s`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status === "DONE" && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleGenerateShareLink()}
              className="rounded border border-sky-700 bg-sky-950/50 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-900/60 disabled:opacity-40"
            >
              {busyAction === "share" ? "Generating..." : "Share Link"}
            </button>
          )}

          {canDownloadPdf && (
            <a
              href={pdfHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded border border-teal-700 bg-teal-950/50 px-3 py-1.5 text-xs font-medium text-teal-200 hover:bg-teal-900/60"
            >
              {unifiedReport ? "Download 10-Section PDF" : "Download PDF"}
            </a>
          )}

          {isTerminal && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleRerun()}
              className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-900 disabled:opacity-40"
            >
              {busyAction === "rerun" ? "Starting..." : "Re-run audit"}
            </button>
          )}

          {!isTerminal && status !== "LOADING" && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleCancel()}
              className="rounded border border-rose-800 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-950 disabled:opacity-40"
            >
              {busyAction === "cancel" ? "Cancelling..." : "Cancel"}
            </button>
          )}

          <Link
            href="/history"
            className="rounded border border-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-900"
          >
            History
          </Link>
        </div>
      </header>

      {shareLink?.url && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-sky-800 bg-sky-950/40 px-4 py-2.5 text-xs">
          <div className="min-w-0 flex-1">
            <span className="mr-2 font-medium text-sky-300">Share URL:</span>
            <span className="break-all font-mono text-slate-100">
              {shareLink.url}
            </span>
            {shareLink.expiresAt && (
              <span className="ml-2 text-slate-400">
                (expires {String(shareLink.expiresAt).slice(0, 10)})
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleCopyShareLink()}
            className="rounded border border-sky-700 px-2.5 py-1 text-sky-200 hover:bg-sky-900/60"
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}

      {loadError && !audit && (
        <div
          role="alert"
          className="rounded border border-rose-800 bg-rose-950/50 p-3 text-xs text-rose-200"
        >
          {loadError}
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

      {/* In-flight: live progress */}
      {audit && !isTerminal && (
        <>
          {progress.status === "UNREACHABLE" && (
            <div
              role="alert"
              className="rounded border border-amber-700 bg-amber-950/50 p-3 text-xs text-amber-200"
            >
              Live stream unavailable; falling back to polling.{" "}
              {progress.lastError ?? ""}
            </div>
          )}
          <div className="glass-panel rounded-lg p-4">
            <div className="mb-2 flex justify-between font-mono text-xs tabular-nums text-slate-300">
              <span>
                {lastEventMessage || "Waiting for the audit engine..."}
              </span>
              <span>{shownPercent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded bg-slate-800">
              <div
                className="h-full bg-teal-500 transition-all"
                style={{ width: `${shownPercent}%` }}
              />
            </div>
          </div>
          {Object.keys(progress.channels).length > 0 && (
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {Object.values(progress.channels).map((ch) => (
                <div key={ch.channel} className="glass-panel rounded-lg p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold uppercase text-white">
                      {ch.channel}
                    </span>
                    <span className="font-mono text-xs text-teal-300">
                      {ch.step}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{ch.message}</p>
                </div>
              ))}
            </section>
          )}
        </>
      )}

      {/* Terminal: failure / cancelled */}
      {status === "FAILED" && (
        <div
          role="alert"
          className={`rounded-lg border p-4 text-sm ${
            isCancelled
              ? "border-slate-700 bg-slate-900/60 text-slate-300"
              : "border-rose-800 bg-rose-950/50 text-rose-200"
          }`}
        >
          {isCancelled
            ? "This audit was cancelled."
            : `Audit failed: ${audit?.errorMessage || "Unknown error"}`}
        </div>
      )}

      {/* Terminal: success */}
      {status === "DONE" && unifiedReport && (
        <UnifiedReportView
          report={unifiedReport}
          overallScore={audit?.overallScore}
          apiBase={apiBase}
          auditId={auditId}
        />
      )}
      {status === "DONE" && !unifiedReport && result && (
        <LegacyReportSummary result={result} />
      )}
      {status === "DONE" && !result && (
        <div className="rounded-lg border border-slate-800 p-4 text-sm text-slate-400">
          This audit finished but no report data was stored.
        </div>
      )}

      {status === "DONE" && (
        <ChecklistPanel
          items={checklist}
          loading={checklistLoading}
          error={checklistError}
          onStatusChange={handleChecklistStatusChange}
        />
      )}
    </div>
  );
}

export default function AuditDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <AppShell>
      <Suspense
        fallback={<p className="text-sm text-slate-400">Loading audit...</p>}
      >
        <AuditDetail auditId={id} />
      </Suspense>
    </AppShell>
  );
}
