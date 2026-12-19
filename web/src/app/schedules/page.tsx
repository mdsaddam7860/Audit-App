"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import {
  createSchedule,
  fetchClients,
  fetchSchedules,
  type ClientRecord,
  type ScheduleRecord,
} from "@/lib/phase3Api";

export default function SchedulesPage() {
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [clientId, setClientId] = useState("");
  const [frequency, setFrequency] = useState<"weekly" | "monthly" | "custom">(
    "weekly"
  );
  const [cronExpression, setCronExpression] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [scheds, clientList] = await Promise.all([
          fetchSchedules(),
          fetchClients(),
        ]);
        if (active) {
          setSchedules(scheds);
          setClients(clientList);
          if (clientList.length > 0) {
            setClientId((prev) => prev || clientList[0].id);
          }
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load schedules."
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
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!clientId.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await createSchedule({
        clientId: clientId.trim(),
        frequency,
        cronExpression: frequency === "custom" ? cronExpression.trim() : undefined,
        timezone: timezone.trim() || "UTC",
      });
      setSchedules((prev) => [created, ...prev]);
      setCronExpression("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create schedule."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const clientNameById = new Map(clients.map((c) => [c.id, c.name]));

  return (
    <AppShell>
      <div className="space-y-6">
        <header className="border-b border-slate-800 pb-4">
          <h1 className="text-2xl font-semibold text-white">Audit Schedules</h1>
          <p className="text-sm text-slate-400">
            Configure recurring weekly, monthly, or custom cron audit runs.
          </p>
        </header>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-xl border border-slate-800 bg-slate-950 p-5 space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Client
              </label>
              {clients.length > 0 ? (
                <select
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="Client ID"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Frequency
              </label>
              <select
                value={frequency}
                onChange={(e) =>
                  setFrequency(
                    e.target.value as "weekly" | "monthly" | "custom"
                  )
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="custom">Custom Cron</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Timezone
              </label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          {frequency === "custom" && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                5-Field Cron Expression
              </label>
              <input
                type="text"
                required
                value={cronExpression}
                onChange={(e) => setCronExpression(e.target.value)}
                placeholder="0 9 * * 1"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-sm text-white"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {submitting ? "Creating..." : "Create Schedule"}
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

        {loading ? (
          <p className="text-sm text-slate-400">Loading schedules...</p>
        ) : schedules.length === 0 ? (
          <p className="text-sm text-slate-400">No schedules configured yet.</p>
        ) : (
          <div className="space-y-3">
            {schedules.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 p-4 text-sm"
              >
                <div>
                  <p className="font-semibold text-white">
                    {clientNameById.get(s.clientId) ?? s.clientId}
                  </p>
                  <p className="font-mono text-xs text-slate-400">
                    {s.frequency} · {s.cronExpression} · {s.timezone}
                  </p>
                </div>
                <span className="rounded-full border border-slate-700 px-2.5 py-0.5 text-xs text-teal-300">
                  {s.paused ? "PAUSED" : "ACTIVE"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
