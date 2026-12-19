"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";

interface SharedAuditPayload {
  id: string;
  businessName?: string;
  status: string;
  overallScore?: number | null;
  completedAt?: string | null;
  summary?: string | null;
}

export default function SharedAuditPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [token, setToken] = useState("");
  const [report, setReport] = useState<SharedAuditPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void params.then((p) => {
      if (active) setToken(p.token);
    });
    return () => {
      active = false;
    };
  }, [params]);

  useEffect(() => {
    if (!token) return;
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<SharedAuditPayload>(
          `/share/${encodeURIComponent(token)}`
        );
        if (active) setReport(data);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Share link is invalid or expired."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <main className="mx-auto max-w-3xl p-6 text-slate-100 space-y-5">
      <header className="border-b border-slate-800 pb-4">
        <h1 className="text-xl font-semibold text-white">Shared Audit Report</h1>
        <p className="font-mono text-xs text-slate-400">Token: {token || "..."}</p>
      </header>

      {loading && <p className="text-sm text-slate-400">Loading shared report...</p>}

      {error && (
        <div
          role="alert"
          className="rounded border border-rose-800 bg-rose-950/60 px-4 py-3 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      {report && (
        <section className="glass-panel rounded-2xl p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-white">
              {report.businessName || report.id}
            </h2>
            <span className="font-mono text-sm text-teal-300 tabular-nums">
              {report.overallScore != null ? `${report.overallScore}/100` : report.status}
            </span>
          </div>
          {report.completedAt && (
            <p className="text-xs text-slate-400">
              Completed: {new Date(report.completedAt).toLocaleString()}
            </p>
          )}
          {report.summary && (
            <p className="text-sm text-slate-200 whitespace-pre-wrap">
              {report.summary}
            </p>
          )}
        </section>
      )}
    </main>
  );
}
