"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, API_URL } from "@/lib/api";

interface AuditHistoryItem {
  id: string;
  status: string;
  pdfKey?: string | null;
  createdAt?: string | null;
  inputs?: Record<string, unknown> | null;
  overallScore?: number | null;
}

export default function HistoryPage() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [err, setError] = useState("");
  const [items, setItems] = useState<AuditHistoryItem[]>([]);

  useEffect(() => {
    let active = true;

    async function run() {
      try {
        const res = await api.get("/api/audits", { params: { q } });
        if (active) setItems(res.data.items || []);
      } catch (caught: unknown) {
        if (!active) return;
        const message =
          caught instanceof Error ? caught.message : "Unexpected request failure";
        setError(message);
      }
    }

    void run();
    return () => {
      active = false;
    };
  }, [q]);

  async function handleReaudit(auditId: string) {
    try {
      const { data } = await api.post(`/api/audits/${auditId}/reaudit`, {
        aiProvider: "gemini",
        aiModel: "gemini-3.5-flash-lite",
      });
      router.push(`/audits/${encodeURIComponent(data.id)}`);
    } catch (caught: unknown) {
      setError(
        caught instanceof Error ? caught.message : "Failed to re-audit."
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-white">Audit History</h1>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search URL or handle..."
          className="rounded-xl bg-slate-950/70 border border-slate-700 px-3.5 py-2 text-sm text-white"
        />
      </div>
      {err && (
        <div
          role="alert"
          className="rounded-xl border border-rose-800 bg-rose-950/60 px-4 py-2 text-xs text-rose-200"
        >
          {err}
        </div>
      )}
      <div className="glass-panel rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Targets</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Score</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {items.map((a) => (
              <tr key={a.id} className="hover:bg-slate-900/40">
                <td className="px-4 py-3 text-slate-300">
                  {String(a.createdAt ?? "").slice(0, 16).replace("T", " ")}
                </td>
                <td className="px-4 py-3 text-slate-200 max-w-xs truncate">
                  {Object.values(a.inputs || {})
                    .filter(Boolean)
                    .join(", ")}
                </td>
                <td className="px-4 py-3 text-sky-300">{a.status}</td>
                <td className="px-4 py-3 font-semibold text-white">
                  {a.overallScore != null ? `${a.overallScore}/100` : "—"}
                </td>
                <td className="px-4 py-3 text-right space-x-3">
                  <Link
                    href={`/audits/${encodeURIComponent(a.id)}`}
                    className="text-sky-400 hover:underline"
                  >
                    View
                  </Link>
                  <button
                    onClick={() => handleReaudit(a.id)}
                    className={
                      a.status === "FAILED"
                        ? "text-amber-400 hover:underline font-semibold"
                        : "text-indigo-400 hover:underline"
                    }
                  >
                    {a.status === "FAILED" ? "Retry" : "Re-audit"}
                  </button>
                  {a.pdfKey && (
                    <a
                      href={`${API_URL}/api/audits/${a.id}/pdf`}
                      className="text-emerald-400 hover:underline"
                    >
                      PDF
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
