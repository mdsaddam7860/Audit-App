"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { fetchAuditCompare, type CompareAuditRecord } from "@/lib/phase3Api";

export default function CompareAuditsPage() {
  const [idsInput, setIdsInput] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("ids") ?? "";
  });
  const [loading, setLoading] = useState(() => Boolean(idsInput.trim()));
  const [error, setError] = useState<string | null>(null);
  const [audits, setAudits] = useState<CompareAuditRecord[]>([]);

  async function runCompare(rawIds: string) {
    const ids = rawIds
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!ids.length) {
      setAudits([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchAuditCompare(ids);
      setAudits(rows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to compare audits."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const initialIds = idsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!initialIds.length) return;

    let cancelled = false;
    fetchAuditCompare(initialIds)
      .then((rows) => {
        if (!cancelled) {
          setError(null);
          setAudits(rows);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to compare audits."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scores = audits
    .map((a) => a.overallScore)
    .filter((s): s is number => typeof s === "number");
  const delta =
    scores.length >= 2 ? scores[0] - scores[scores.length - 1] : null;

  return (
    <AppShell>
      <div className="space-y-6">
        <header className="border-b border-slate-800 pb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-white">
              Compare Audits
            </h1>
            <p className="text-sm text-slate-400">
              Compare scores and completion status across up to 5 audit runs.
            </p>
          </div>
          {delta !== null && (
            <span className="font-mono text-sm rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-teal-300 tabular-nums">
              Delta: {delta >= 0 ? `+${delta}` : delta} pts
            </span>
          )}
        </header>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runCompare(idsInput);
          }}
          className="flex flex-wrap gap-3"
        >
          <input
            type="text"
            value={idsInput}
            onChange={(e) => setIdsInput(e.target.value)}
            placeholder="Paste comma-separated audit IDs (e.g. id1,id2)"
            className="flex-1 min-w-[260px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {loading ? "Comparing..." : "Compare"}
          </button>
        </form>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-800 bg-rose-950/60 px-4 py-3 text-sm text-rose-200"
          >
            {error}
          </div>
        )}

        {audits.length > 0 && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {audits.map((audit) => (
              <div
                key={audit.id}
                className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/audits/${encodeURIComponent(audit.id)}`}
                    className="font-mono text-xs text-sky-400 hover:underline truncate"
                  >
                    {audit.id}
                  </Link>
                  <span className="text-xs text-slate-400">{audit.status}</span>
                </div>
                <p className="font-mono text-2xl font-semibold text-white tabular-nums">
                  {typeof audit.overallScore === "number"
                    ? `${audit.overallScore}/100`
                    : "N/A"}
                </p>
                {audit.completedAt && (
                  <p className="text-xs text-slate-400">
                    Completed: {new Date(audit.completedAt).toLocaleString()}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
