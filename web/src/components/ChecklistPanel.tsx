"use client";

import React from "react";

export interface ChecklistRow {
  id: string;
  channel: string;
  title: string;
  status: "OPEN" | "IN_PROGRESS" | "DONE" | "DISMISSED";
  dueDate?: string | null;
}

interface Props {
  items: ChecklistRow[];
  loading?: boolean;
  error?: string | null;
  onStatusChange: (id: string, status: ChecklistRow["status"]) => void | Promise<void>;
}

export function ChecklistPanel({
  items,
  loading = false,
  error = null,
  onStatusChange,
}: Props) {
  return (
    <section className="rounded-lg border border-slate-800 bg-slate-950 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white">Recommendations Checklist</h2>
        <span className="font-mono text-xs text-slate-400 tabular-nums">
          {items.filter((i) => i.status === "DONE").length}/{items.length} done
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded border border-rose-800 bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-slate-400">Loading checklist...</p>
      ) : !items.length ? (
        <p className="text-xs text-slate-400">No open recommendations.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900 px-3 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <span className="mr-2 font-mono uppercase text-teal-400">
                  {item.channel}
                </span>
                <span className="text-slate-100">{item.title}</span>
                {item.dueDate && (
                  <span className="ml-2 font-mono text-[11px] text-slate-400">
                    due {String(item.dueDate).slice(0, 10)}
                  </span>
                )}
              </div>
              <select
                aria-label={`Status for ${item.title}`}
                value={item.status}
                onChange={(e) =>
                  void onStatusChange(
                    item.id,
                    e.target.value as ChecklistRow["status"]
                  )
                }
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
              >
                <option value="OPEN">OPEN</option>
                <option value="IN_PROGRESS">IN_PROGRESS</option>
                <option value="DONE">DONE</option>
                <option value="DISMISSED">DISMISSED</option>
              </select>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
