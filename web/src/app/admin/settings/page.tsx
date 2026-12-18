"use client";

import React, { useState } from "react";
import { apiFetch } from "@/lib/apiClient";

export default function AdminSettingsPage() {
  const [companyName, setCompanyName] = useState("VisionAudit");
  const [primaryColor, setPrimaryColor] = useState("#0f172a");
  const [accentColor, setAccentColor] = useState("#0d9488");
  const [footerText, setFooterText] = useState("Confidential Digital Presence Audit");
  const [retentionDays, setRetentionDays] = useState(90);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/admin/settings", {
      method: "PUT",
      body: JSON.stringify({ companyName, primaryColor, accentColor, footerText, retentionDays }),
    });
    setStatusMsg("Settings saved.");
  }

  async function testSmtp() {
    const res = await apiFetch<{ ok: boolean; message?: string }>("/admin/settings/test-smtp", {
      method: "POST",
    });
    setStatusMsg(res.ok ? "SMTP test succeeded." : res.message ?? "SMTP test failed.");
  }

  return (
    <main className="mx-auto max-w-3xl p-6 text-slate-100 space-y-5">
      <h1 className="text-xl font-semibold text-white">Admin Settings &amp; White-Label</h1>
      <form onSubmit={(e) => void saveSettings(e)} className="space-y-4 rounded-lg border border-slate-800 bg-slate-950 p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="wl-company" className="block text-xs text-slate-300">Company Name</label>
            <input id="wl-company" value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
          </div>
          <div>
            <label htmlFor="wl-retention" className="block text-xs text-slate-300">Retention Days</label>
            <input id="wl-retention" type="number" min={7} value={retentionDays} onChange={(e) => setRetentionDays(Number(e.target.value))} className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono tabular-nums" />
          </div>
          <div>
            <label htmlFor="wl-primary" className="block text-xs text-slate-300">Primary Color</label>
            <input id="wl-primary" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono" />
          </div>
          <div>
            <label htmlFor="wl-accent" className="block text-xs text-slate-300">Accent Color</label>
            <input id="wl-accent" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white font-mono" />
          </div>
        </div>
        <div>
          <label htmlFor="wl-footer" className="block text-xs text-slate-300">Footer Text</label>
          <input id="wl-footer" value={footerText} onChange={(e) => setFooterText(e.target.value)} className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
        </div>
        <div className="flex gap-3">
          <button type="submit" className="rounded bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-500">
            Save Settings
          </button>
          <button type="button" onClick={() => void testSmtp()} className="rounded border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-900">
            Test SMTP
          </button>
        </div>
        {statusMsg && <p role="status" className="text-xs text-emerald-300">{statusMsg}</p>}
      </form>
    </main>
  );
}
