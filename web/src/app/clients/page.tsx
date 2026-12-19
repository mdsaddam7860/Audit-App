"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";

interface ClientRecord {
  id: string;
  name: string;
  domain?: string | null;
  contactEmail?: string | null;
}

export default function ClientsPage() {
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  async function loadClients() {
    try {
      const res = await apiFetch<{ clients?: ClientRecord[] }>("/clients");
      setClients(res.clients || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load clients.");
    }
  }

  useEffect(() => {
    let active = true;

    async function run() {
      try {
        const res = await apiFetch<{ clients?: ClientRecord[] }>("/clients");
        if (active) setClients(res.clients || []);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load clients."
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
    setStatus(null);
    try {
      await apiFetch("/clients", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          domain: domain.trim() || undefined,
          contactEmail: contactEmail.trim() || undefined,
        }),
      });
      setName("");
      setDomain("");
      setContactEmail("");
      setStatus("Client created.");
      await loadClients();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create client.");
    }
  }

  return (
    <main className="mx-auto max-w-5xl p-6 text-slate-100 space-y-5">
      <h1 className="text-xl font-semibold text-white">Clients</h1>

      <form
        onSubmit={(e) => void handleCreate(e)}
        className="grid grid-cols-1 gap-3 sm:grid-cols-4 rounded-lg border border-slate-800 bg-slate-950 p-4"
      >
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Client name"
          className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        />
        <input
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="example.com"
          className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        />
        <input
          type="email"
          value={contactEmail}
          onChange={(e) => setContactEmail(e.target.value)}
          placeholder="contact@example.com"
          className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        />
        <button
          type="submit"
          className="rounded bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-500"
        >
          Add Client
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
      {status && (
        <div
          role="status"
          className="rounded border border-emerald-800 bg-emerald-950/60 px-4 py-2 text-xs text-emerald-200"
        >
          {status}
        </div>
      )}

      <div className="glass-panel rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Domain</th>
              <th className="px-4 py-3">Contact</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {clients.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 text-white">{c.name}</td>
                <td className="px-4 py-3 font-mono text-xs text-sky-300">
                  {c.domain || "—"}
                </td>
                <td className="px-4 py-3 text-slate-300">
                  {c.contactEmail || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
