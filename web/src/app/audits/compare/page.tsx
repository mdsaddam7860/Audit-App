"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/apiClient";

interface CompareAuditSummary {
  id: string;
  businessName?: string;
  status: string;
  overallScore?: number | null;
  createdAt?: string;
  scores?: Record<string, number>;
}

interface CompareResponse {
  audits: CompareAuditSummary[];
}

function CompareAuditsContent() {
  const searchParams = useSearchParams();
  const idsParam = searchParams.get("ids") ?? "";
  const [idsInput, setIdsInput] = useState(idsParam);
  const [audits, setAudits] = useState<CompareAuditSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function loadComparison(rawIds: string) {
    const ids = rawIds
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.length < 2) {
      setError("Enter at least two comma-separated audit IDs to compare.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<CompareResponse>(
        `/audits/compare?ids=${encodeURIComponent(ids.join(","))}`
      );
      setAudits(data.audits || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to compare audits."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const ids = idsParam
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.length < 2) return;

    let active = true;

    async function run() {
      try {
        const data = await apiFetch<CompareResponse>(
          `/audits/compare?ids=${encodeURIComponent(ids.join(","))}`
        );
        if (active) {
          setAudits(data.audits || []);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to compare audits."
          );
        }
      }
    }

    void run();
    return () => {
      active = false;
    };
  }, [idsParam]);

  return (
    <main className="mx-auto max-w-5xl p-6 text-slate-100 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Compare Audits</h1>
          <p className="text-xs text-slate-400">
            Side-by-side score comparison across historical runs.
          </p>
        </div>
        <Link
          href="/history"
          className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-900"
        >
          Back to History
        </Link>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadComparison(idsInput);
        }}
        className="flex flex-wrap gap-3 rounded-lg border border-slate-800 bg-slate-950 p-4"
      >
        <input
          value={idsInput}
          onChange={(e) => setIdsInput(e.target.value)}
          placeholder="audit_id_1, audit_id_2"
          className="flex-1 min-w-[240px] rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-50"
        >
          {loading ? "Comparing..." : "Compare"}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded border border-rose-800 bg-rose-950/60 px-4 py-2 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {audits.length > 0 && (
        <div className="glass-panel rounded-2xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Audit ID</th>
                <th className="px-4 py-3">Business</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Overall Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {audits.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-mono text-xs text-sky-300">
                    <Link
                      href={`/audits/${encodeURIComponent(a.id)}`}
                      className="hover:underline"
                    >
                      {a.id}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-white">
                    {a.businessName || "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-300">{a.status}</td>
                  <td className="px-4 py-3 font-mono text-white tabular-nums">
                    {a.overallScore != null ? `${a.overallScore}/100` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

export default function CompareAuditsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-slate-400">Loading comparison...</div>
      }
    >
      <CompareAuditsContent />
    </Suspense>
  );
}
