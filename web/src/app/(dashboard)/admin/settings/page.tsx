"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";

interface Settings {
  companyName: string;
  tagline: string;
  website: string;
  supportEmail: string;
  contactPhone: string;
  address: string;
  logoUrl: string;
  primaryColor: string;
  accentColor: string;
  footerText: string;
  reportDisclaimer: string;
  timezone: string;
  retentionDays: number;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpFromName: string;
  smtpFromEmail: string;
}

interface SettingsResponse {
  settings: Settings;
  smtpPasswordSet: boolean;
}

const EMPTY: Settings = {
  companyName: "VisionAudit",
  tagline: "",
  website: "",
  supportEmail: "",
  contactPhone: "",
  address: "",
  logoUrl: "",
  primaryColor: "#0f172a",
  accentColor: "#0d9488",
  footerText: "Confidential Digital Presence Audit",
  reportDisclaimer: "This report is based on publicly visible information captured at the time of the audit.",
  timezone: "Asia/Kolkata",
  retentionDays: 90,
  smtpHost: "",
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: "",
  smtpFromName: "",
  smtpFromEmail: "",
};

const inputCls =
  "mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none";

function Field({
  id,
  label,
  hint,
  className,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-xs font-medium text-slate-300">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}

export default function AdminSettingsPage() {
  const [form, setForm] = useState<Settings>(EMPTY);
  const [passwordSet, setPasswordSet] = useState(false);
  const [smtpPassword, setSmtpPassword] = useState("");
  const [testTo, setTestTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<SettingsResponse>("/admin/settings")
      .then((data) => {
        if (!active) return;
        setForm({ ...EMPTY, ...data.settings });
        setPasswordSet(data.smtpPasswordSet);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setStatus({ kind: "error", text: err instanceof Error ? err.message : "Could not load settings." });
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function set<K extends keyof Settings>(key: K, value: Settings[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const body: Record<string, unknown> = { ...form };
      if (smtpPassword) body.smtpPassword = smtpPassword;
      const data = await apiFetch<SettingsResponse>("/admin/settings", {
        method: "PUT",
        body: JSON.stringify(body),
      });
      setForm({ ...EMPTY, ...data.settings });
      setPasswordSet(data.smtpPasswordSet);
      setSmtpPassword("");
      setStatus({ kind: "ok", text: "Settings saved." });
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof Error ? err.message : "Could not save settings." });
    } finally {
      setSaving(false);
    }
  }

  async function testSmtp() {
    setTesting(true);
    setStatus(null);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string }>("/admin/settings/test-smtp", {
        method: "POST",
        body: JSON.stringify(testTo.trim() ? { to: testTo.trim() } : {}),
      });
      setStatus({ kind: res.ok ? "ok" : "error", text: res.message ?? (res.ok ? "SMTP test succeeded." : "SMTP test failed.") });
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof Error ? err.message : "SMTP test failed." });
    } finally {
      setTesting(false);
    }
  }

  const section = "space-y-4 rounded-lg border border-slate-800 bg-slate-950 p-4 sm:p-5";
  const grid = "grid grid-cols-1 gap-4 sm:grid-cols-2";

  return (
    <div className="max-w-4xl space-y-5 text-slate-100">
      <div>
        <h1 className="text-xl font-semibold text-white">Admin Settings &amp; White-Label</h1>
        <p className="mt-1 text-sm text-slate-400">
          Company details, report branding and email delivery. Branding is applied to every generated PDF report.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-slate-400">Loading settings…</p>
      ) : (
        <form onSubmit={(e) => void saveSettings(e)} className="space-y-5">
          <section className={section}>
            <h2 className="text-sm font-semibold text-white">Company details</h2>
            <div className={grid}>
              <Field id="s-company" label="Company name">
                <input id="s-company" required value={form.companyName} onChange={(e) => set("companyName", e.target.value)} className={inputCls} />
              </Field>
              <Field id="s-tagline" label="Tagline">
                <input id="s-tagline" value={form.tagline} onChange={(e) => set("tagline", e.target.value)} className={inputCls} />
              </Field>
              <Field id="s-website" label="Website" hint="Include https://">
                <input id="s-website" type="url" value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="https://example.com" className={inputCls} />
              </Field>
              <Field id="s-email" label="Support email">
                <input id="s-email" type="email" value={form.supportEmail} onChange={(e) => set("supportEmail", e.target.value)} className={inputCls} />
              </Field>
              <Field id="s-phone" label="Contact phone">
                <input id="s-phone" value={form.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} className={inputCls} />
              </Field>
              <Field id="s-tz" label="Timezone">
                <input id="s-tz" value={form.timezone} onChange={(e) => set("timezone", e.target.value)} placeholder="Asia/Kolkata" className={inputCls} />
              </Field>
              <Field id="s-address" label="Address" className="sm:col-span-2">
                <textarea id="s-address" rows={2} value={form.address} onChange={(e) => set("address", e.target.value)} className={inputCls} />
              </Field>
            </div>
          </section>

          <section className={section}>
            <h2 className="text-sm font-semibold text-white">Report branding</h2>
            <div className={grid}>
              <Field id="s-logo" label="Logo URL" hint="Public image URL shown in the PDF header">
                <input id="s-logo" type="url" value={form.logoUrl} onChange={(e) => set("logoUrl", e.target.value)} placeholder="https://…/logo.png" className={inputCls} />
              </Field>
              <Field id="s-footer" label="Footer text">
                <input id="s-footer" value={form.footerText} onChange={(e) => set("footerText", e.target.value)} className={inputCls} />
              </Field>
              <Field id="s-primary" label="Primary colour">
                <div className="mt-1 flex items-center gap-2">
                  <input aria-label="Primary colour picker" type="color" value={form.primaryColor} onChange={(e) => set("primaryColor", e.target.value)} className="h-9 w-12 shrink-0 cursor-pointer rounded border border-slate-700 bg-slate-900" />
                  <input id="s-primary" value={form.primaryColor} onChange={(e) => set("primaryColor", e.target.value)} className={`${inputCls} mt-0 font-mono`} />
                </div>
              </Field>
              <Field id="s-accent" label="Accent colour">
                <div className="mt-1 flex items-center gap-2">
                  <input aria-label="Accent colour picker" type="color" value={form.accentColor} onChange={(e) => set("accentColor", e.target.value)} className="h-9 w-12 shrink-0 cursor-pointer rounded border border-slate-700 bg-slate-900" />
                  <input id="s-accent" value={form.accentColor} onChange={(e) => set("accentColor", e.target.value)} className={`${inputCls} mt-0 font-mono`} />
                </div>
              </Field>
              <Field id="s-disclaimer" label="Report disclaimer" className="sm:col-span-2">
                <textarea id="s-disclaimer" rows={3} value={form.reportDisclaimer} onChange={(e) => set("reportDisclaimer", e.target.value)} className={inputCls} />
              </Field>
            </div>
            <div className="overflow-hidden rounded border border-slate-800">
              <div className="flex items-center justify-between gap-3 px-4 py-3" style={{ background: form.primaryColor }}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{form.companyName || "Company name"}</p>
                  <p className="truncate text-xs text-slate-300">{form.tagline || "Unified Digital Presence Audit"}</p>
                </div>
                <span className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ background: form.accentColor }}>
                  5.3 / 10
                </span>
              </div>
              <div className="border-t-2 bg-white px-4 py-2 text-[11px] text-slate-600" style={{ borderColor: form.accentColor }}>
                {form.footerText}
              </div>
            </div>
          </section>

          <section className={section}>
            <h2 className="text-sm font-semibold text-white">Data retention</h2>
            <Field id="s-retention" label="Retention (days)" hint="Between 7 and 3650" className="max-w-xs">
              <input id="s-retention" type="number" min={7} max={3650} value={form.retentionDays} onChange={(e) => set("retentionDays", Number(e.target.value))} className={`${inputCls} font-mono tabular-nums`} />
            </Field>
          </section>

          <section className={section}>
            <h2 className="text-sm font-semibold text-white">Email (SMTP)</h2>
            <div className={grid}>
              <Field id="s-host" label="SMTP host">
                <input id="s-host" value={form.smtpHost} onChange={(e) => set("smtpHost", e.target.value)} placeholder="smtp.gmail.com" className={inputCls} />
              </Field>
              <Field id="s-port" label="Port">
                <input id="s-port" type="number" min={1} max={65535} value={form.smtpPort} onChange={(e) => set("smtpPort", Number(e.target.value))} className={`${inputCls} font-mono`} />
              </Field>
              <Field id="s-user" label="Username">
                <input id="s-user" autoComplete="off" value={form.smtpUser} onChange={(e) => set("smtpUser", e.target.value)} className={inputCls} />
              </Field>
              <Field id="s-pass" label="Password" hint={passwordSet ? "A password is saved. Leave blank to keep it." : "Stored encrypted; never shown again."}>
                <input id="s-pass" type="password" autoComplete="new-password" value={smtpPassword} onChange={(e) => setSmtpPassword(e.target.value)} placeholder={passwordSet ? "••••••••" : ""} className={inputCls} />
              </Field>
              <Field id="s-fromname" label="From name">
                <input id="s-fromname" value={form.smtpFromName} onChange={(e) => set("smtpFromName", e.target.value)} className={inputCls} />
              </Field>
              <Field id="s-fromemail" label="From email">
                <input id="s-fromemail" type="email" value={form.smtpFromEmail} onChange={(e) => set("smtpFromEmail", e.target.value)} className={inputCls} />
              </Field>
              <label className="flex items-center gap-2 text-sm text-slate-300 sm:col-span-2">
                <input type="checkbox" checked={form.smtpSecure} onChange={(e) => set("smtpSecure", e.target.checked)} />
                Use SSL/TLS (usually port 465; leave off for STARTTLS on 587)
              </label>
            </div>
            <div className="flex flex-col gap-2 border-t border-slate-800 pt-4 sm:flex-row sm:items-end">
              <Field id="s-testto" label="Send test email to (optional)" className="sm:flex-1">
                <input id="s-testto" type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="Defaults to support email" className={inputCls} />
              </Field>
              <button type="button" disabled={testing} onClick={() => void testSmtp()} className="rounded border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-900 disabled:opacity-50">
                {testing ? "Testing…" : "Test SMTP"}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">Save your SMTP settings first — the test uses the saved values.</p>
          </section>

          {status ? (
            <p role="status" className={`rounded border px-3 py-2 text-sm ${status.kind === "ok" ? "border-emerald-700 bg-emerald-950/40 text-emerald-300" : "border-red-800 bg-red-950/40 text-red-300"}`}>
              {status.text}
            </p>
          ) : null}

          <div>
            <button type="submit" disabled={saving} className="rounded bg-teal-600 px-5 py-2 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-50">
              {saving ? "Saving…" : "Save settings"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
