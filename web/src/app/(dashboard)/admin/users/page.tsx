"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface AdminUser {
  id: string;
  email: string;
  role: string;
  isActive?: boolean;
  _count?: { audits?: number };
}

export default function AdminUsersPage() {
  const [err, setError] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);

  useEffect(() => {
    let active = true;

    async function run() {
      try {
        const res = await api.get("/api/admin/users");
        if (active) setUsers(res.data.users || []);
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
      <h1 className="text-2xl font-bold text-white">Team Members & Access</h1>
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
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Audits</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 text-white">{u.email}</td>
                <td className="px-4 py-3 text-sky-300 font-semibold">
                  {u.role}
                </td>
                <td className="px-4 py-3">
                  {u.isActive ? "Active" : "Deactivated"}
                </td>
                <td className="px-4 py-3 text-slate-300">
                  {u._count?.audits ?? 0}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
