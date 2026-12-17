"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  useEffect(() => {
    api.get("/api/admin/users").then((res) => setUsers(res.data.users || []));
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Team Members & Access</h1>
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
                <td className="px-4 py-3 text-sky-300 font-semibold">{u.role}</td>
                <td className="px-4 py-3">{u.isActive ? "Active" : "Deactivated"}</td>
                <td className="px-4 py-3 text-slate-300">{u._count?.audits ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
