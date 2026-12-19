"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { createClient, fetchClients, type ClientRecord } from "@/lib/phase3Api";

export default function ClientsPage() {
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [competitorsInput, setCompetitorsInput] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const list = await fetchClients();
        if (active) setClients(list);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load clients.");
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
    if (!name.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await createClient({
        name: name.trim(),
        notes: notes.trim() || undefined,
        tags: tagsInput
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        competitors: competitorsInput
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean),
      });
      setClients((prev) => [created, ...prev]);
      setName("");
      setNotes("");
      setTagsInput("");
      setCompetitorsInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create client.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <header className="border-b border-slate-800 pb-4">
          <h1 className="text-2xl font-semibold text-white">Clients</h1>
          <p className="text-sm text-slate-400">
            Manage client profiles, tags, and competitor benchmarks.
          </p>
        </header>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-xl border border-slate-800 bg-slate-950 p-5 space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Client Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Acme Dental"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Tags (comma-separated)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="healthcare, local-seo"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Competitors (up to 3, comma-separated)
              </label>
              <input
                type="text"
                value={competitorsInput}
                onChange={(e) => setCompetitorsInput(e.target.value)}
                placeholder="Rival A, Rival B"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Key targets or account context"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Add Client"}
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
          <p className="text-sm text-slate-400">Loading clients...</p>
        ) : clients.length === 0 ? (
          <p className="text-sm text-slate-400">No clients created yet.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {clients.map((client) => (
              <article
                key={client.id}
                className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-white">
                    {client.name}
                  </h2>
                  <span className="font-mono text-[11px] text-slate-500">
                    {client.id.slice(0, 8)}
                  </span>
                </div>
                {client.notes && (
                  <p className="text-xs text-slate-300">{client.notes}</p>
                )}
                {!!client.tags?.length && (
                  <div className="flex flex-wrap gap-1.5">
                    {client.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-sky-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                {!!client.competitors?.length && (
                  <p className="text-[11px] text-slate-400">
                    Competitors: {client.competitors.join(", ")}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
