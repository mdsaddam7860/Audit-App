"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface MemberUsage {
  id: string;
  email: string;
  auditsWeek: number;
  auditsMonth: number;
  succeeded: number;
  failed: number;
  estimatedCostUsd?: number | string | null;
}

export default function AdminUsagePage() {
  const [members, setMembers] = useState<MemberUsage[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function run() {
      try {
        const res = await api.get("/api/admin/usage");
        if (active) setMembers(res.data.members || []);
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
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">
        Team Usage & Gemini Cost (30 Days)
      </h1>
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-800 bg-rose-950/60 px-4 py-2 text-xs text-rose-200"
        >
          {error}
        </div>
      )}
      <div className="glass-panel rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">7d Audits</th>
              <th className="px-4 py-3">30d Audits</th>
              <th className="px-4 py-3">Success / Fail</th>
              <th className="px-4 py-3">Est. Cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {members.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3 text-white">{m.email}</td>
                <td className="px-4 py-3 text-slate-200">{m.auditsWeek}</td>
                <td className="px-4 py-3 text-slate-200">{m.auditsMonth}</td>
                <td className="px-4 py-3">
                  <span className="text-emerald-400">{m.succeeded}</span> /{" "}
                  <span className="text-rose-400">{m.failed}</span>
                </td>
                <td className="px-4 py-3 text-sky-300">
                  ${Number(m.estimatedCostUsd ?? 0).toFixed(4)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
