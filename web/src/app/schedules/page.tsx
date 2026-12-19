"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";

interface ScheduleItem {
  id: string;
  businessName?: string;
  cadence: "WEEKLY" | "MONTHLY" | string;
  enabled: boolean;
  nextRunAt?: string | null;
}

export default function SchedulesPage() {
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [businessName, setBusinessName] = useState("");
  const [cadence, setCadence] = useState<"WEEKLY" | "MONTHLY">("WEEKLY");
  const [error, setError] = useState<string | null>(null);

  async function loadSchedules() {
    try {
      const res = await apiFetch<{ schedules?: ScheduleItem[] }>("/schedules");
      setSchedules(res.schedules || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load schedules."
      );
    }
  }

  useEffect(() => {
    let active = true;

    async function run() {
      try {
        const res = await apiFetch<{ schedules?: ScheduleItem[] }>(
          "/schedules"
        );
        if (active) setSchedules(res.schedules || []);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load schedules."
          );
        }
      }
    }

    void run();
    return () => {
      active = false;
    };
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch("/schedules", {
        method: "POST",
        body: JSON.stringify({ businessName: businessName.trim(), cadence }),
      });
      setBusinessName("");
      await loadSchedules();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create schedule."
      );
    }
  }

  return (
    <main className="mx-auto max-w-5xl p-6 text-slate-100 space-y-5">
      <h1 className="text-xl font-semibold text-white">
        Recurring Audit Schedules
      </h1>

      <form
        onSubmit={(e) => void handleCreate(e)}
        className="flex flex-wrap gap-3 rounded-lg border border-slate-800 bg-slate-950 p-4"
      >
        <input
          required
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          placeholder="Business name"
          className="flex-1 min-w-[220px] rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        />
        <select
          value={cadence}
          onChange={(e) => setCadence(e.target.value as "WEEKLY" | "MONTHLY")}
          className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        >
          <option value="WEEKLY">Weekly</option>
          <option value="MONTHLY">Monthly</option>
        </select>
        <button
          type="submit"
          className="rounded bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-500"
        >
          Create Schedule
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

      <div className="glass-panel rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Business</th>
              <th className="px-4 py-3">Cadence</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Next Run</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {schedules.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-3 text-white">
                  {s.businessName || s.id}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-sky-300">
                  {s.cadence}
                </td>
                <td className="px-4 py-3 text-slate-300">
                  {s.enabled ? "Enabled" : "Paused"}
                </td>
                <td className="px-4 py-3 text-slate-400">
                  {s.nextRunAt
                    ? String(s.nextRunAt).slice(0, 16).replace("T", " ")
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
