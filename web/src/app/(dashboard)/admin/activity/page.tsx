"use client";

import { useEffect, useState } from "react";
import { api, API_URL } from "@/lib/api";

interface ActivityLog {
  id: string;
  action: string;
  ip?: string | null;
  user?: { email?: string | null } | null;
  createdAt?: string | null;
}

export default function AdminActivityPage() {
  const [err, setError] = useState("");
  const [logs, setLogs] = useState<ActivityLog[]>([]);

  useEffect(
    () => {
      let active = true;

      async function run() {
        try {
          api
            .get("/api/admin/activity")
            .then((res) => setLogs(res.data.logs || []));
        } catch (err: unknown) {
          if (!active) return;
          const message =
            err instanceof Error ? err.message : "Unexpected request failure";
          setError(message);
        }
      }

      void run();
      return () => {
        active = false;
      };
    },
    [
      /* [] for admin/*, [q] for history */
    ]
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Activity Audit Log</h1>
        <a
          href={`${API_URL}/api/admin/activity/export`}
          className="px-4 py-2 rounded-xl bg-sky-500 text-slate-950 font-semibold text-sm"
        >
          Export CSV
        </a>
      </div>
      <div className="glass-panel rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Time</th>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-3 text-slate-400">
                  {String(l.createdAt).slice(0, 19)}
                </td>
                <td className="px-4 py-3 text-white">
                  {l.user?.email || "anonymous"}
                </td>
                <td className="px-4 py-3 text-sky-300 font-mono text-xs">
                  {l.action}
                </td>
                <td className="px-4 py-3 text-slate-400">{l.ip || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
