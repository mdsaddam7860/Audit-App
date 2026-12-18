"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";

interface UsagePayload {
  totals: {
    total: number;
    success: number;
    partial: number;
    failed: number;
    cancelled: number;
    costUsd: number;
  };
  budgetAlerts: Array<{ scope: string; level: "80%" | "100%" }>;
}

export default function UsagePage() {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [data, setData] = useState<UsagePayload | null>(null);

  useEffect(() => {
    void apiFetch<UsagePayload>(`/usage?range=${range}`).then(setData).catch(() => setData(null));
  }, [range]);

  return (
    <main className="mx-auto max-w-5xl p-6 text-slate-100 space-y-5">
      <header className="flex items-center justify-between border-b border-slate-800 pb-4">
        <h1 className="text-xl font-semibold text-white">Usage &amp; Budgets</h1>
        <div className="flex gap-2">
          {(["7d", "30d", "90d"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`rounded px-3 py-1 text-xs font-mono ${
                range === r ? "bg-teal-600 text-white" : "border border-slate-700 text-slate-300"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </header>

      {data && (
        <>
          {data.budgetAlerts.map((a, idx) => (
            <div key={idx} role="alert" className="rounded border border-amber-700 bg-amber-950/60 px-4 py-2 text-xs text-amber-200">
              Budget alert: {a.scope} reached {a.level}.
            </div>
          ))}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              ["Total", data.totals.total],
              ["Success", data.totals.success],
              ["Partial", data.totals.partial],
              ["Failed", data.totals.failed],
              ["Cancelled", data.totals.cancelled],
            ].map(([label, val]) => (
              <div key={String(label)} className="rounded-lg border border-slate-800 bg-slate-950 p-4">
                <div className="text-xs text-slate-400">{label}</div>
                <div className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">{val}</div>
              </div>
            ))}
          </section>
        </>
      )}
    </main>
  );
}
