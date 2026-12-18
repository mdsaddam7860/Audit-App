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
  onStatusChange: (id: string, status: ChecklistRow["status"]) => void;
}

export function ChecklistPanel({ items, onStatusChange }: Props) {
  return (
    <section className="rounded-lg border border-slate-800 bg-slate-950 p-4 space-y-3">
      <h2 className="text-sm font-semibold text-white">Recommendations Checklist</h2>
      {!items.length ? (
        <p className="text-xs text-slate-400">No open recommendations.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900 px-3 py-2 text-xs"
            >
              <div>
                <span className="mr-2 font-mono uppercase text-teal-400">{item.channel}</span>
                <span className="text-slate-100">{item.title}</span>
              </div>
              <select
                aria-label={`Status for ${item.title}`}
                value={item.status}
                onChange={(e) => onStatusChange(item.id, e.target.value as ChecklistRow["status"])}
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
