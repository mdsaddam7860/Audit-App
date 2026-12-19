"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/apiClient";

type ChannelKey =
  | "website"
  | "gmb"
  | "instagram"
  | "facebook"
  | "youtube"
  | "linkedin";
const CHANNELS: ChannelKey[] = [
  "website",
  "gmb",
  "instagram",
  "facebook",
  "youtube",
  "linkedin",
];

type TargetsMap = Partial<Record<ChannelKey, string>>;

interface SourceAuditResponse {
  id: string;
  createdAt: string;
  businessName?: string;
  clientId?: string;
  targets?: TargetsMap;
  inputs?: TargetsMap;
  competitors?: string[];
}

function normalizeTargets(raw?: TargetsMap): TargetsMap {
  if (!raw) return {};
  const out: TargetsMap = {};
  for (const key of CHANNELS) {
    const val = raw[key];
    if (typeof val === "string" && val.trim()) {
      out[key] = val.trim();
    }
  }
  return out;
}

export default function NewAuditPage() {
  const router = useRouter();
  const [fromId, setFromId] = useState<string | null>(null);
  const [sourceMeta, setSourceMeta] = useState<{
    id: string;
    createdAt: string;
  } | null>(null);
  const [originalTargets, setOriginalTargets] = useState<TargetsMap>({});
  const [targets, setTargets] = useState<TargetsMap>({});
  const [businessName, setBusinessName] = useState("");
  const [clientId, setClientId] = useState("");
  const [provider, setProvider] = useState<"gemini" | "openai" | "anthropic">(
    "gemini"
  );
  const [competitorsText, setCompetitorsText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const source = params.get("from");
    if (!source) return;

    apiFetch<SourceAuditResponse>(`/audits/${encodeURIComponent(source)}`)
      .then((data) => {
        setFromId(source);
        const nextTargets = normalizeTargets(data.targets ?? data.inputs);
        setOriginalTargets(nextTargets);
        setTargets(nextTargets);
        setSourceMeta({ id: data.id, createdAt: data.createdAt });
        if (data.businessName) setBusinessName(data.businessName);
        if (data.clientId) setClientId(data.clientId);
        if (data.competitors?.length)
          setCompetitorsText(data.competitors.join(", "));
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error ? err.message : "Failed to load source audit"
        );
      });
  }, []);

  function resetToOriginal() {
    setTargets({ ...originalTargets });
  }

  async function handleExecute(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const competitors = competitorsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 3);

      const channelPayload: TargetsMap = {};
      for (const ch of CHANNELS) {
        const trimmed = targets[ch]?.trim();
        if (trimmed) channelPayload[ch] = trimmed;
      }

      const created = await apiFetch<{ id?: string; auditId?: string }>(
        "/audits",
        {
          method: "POST",
          body: JSON.stringify({
            businessName: businessName.trim() || undefined,
            clientId: clientId.trim() || undefined,
            parentAuditId: fromId ?? undefined,
            provider,
            ...channelPayload,
            competitors,
          }),
        }
      );

      const auditId = created.auditId ?? created.id;
      if (!auditId) {
        throw new Error("Audit started, but no audit ID was returned");
      }
      router.push(`/audits/${encodeURIComponent(auditId)}?toast=started`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start audit");
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl p-6 text-slate-100 space-y-5">
      <header className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-white">
            {fromId ? "Re-Audit (Editable Targets)" : "New Audit"}
          </h1>
          {sourceMeta && (
            <p className="mt-1 text-xs text-teal-300">
              Based on audit {sourceMeta.id} from{" "}
              {new Date(sourceMeta.createdAt).toLocaleDateString()}
            </p>
          )}
        </div>
        {fromId && (
          <button
            type="button"
            onClick={resetToOriginal}
            className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-900"
          >
            Reset to original
          </button>
        )}
      </header>

      <form
        onSubmit={handleExecute}
        className="space-y-4 rounded-lg border border-slate-800 bg-slate-950 p-5"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="business-name"
              className="block text-xs text-slate-300"
            >
              Business Name
            </label>
            <input
              id="business-name"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label
              htmlFor="ai-provider"
              className="block text-xs text-slate-300"
            >
              AI Provider
            </label>
            <select
              id="ai-provider"
              value={provider}
              onChange={(e) =>
                setProvider(e.target.value as "gemini" | "openai" | "anthropic")
              }
              className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            >
              <option value="gemini">Gemini (Default)</option>
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {CHANNELS.map((ch) => (
            <div key={ch}>
              <label
                htmlFor={`target-${ch}`}
                className="block text-xs uppercase text-slate-400"
              >
                {ch}
              </label>
              <input
                id={`target-${ch}`}
                value={targets[ch] ?? ""}
                onChange={(e) =>
                  setTargets((prev) => ({ ...prev, [ch]: e.target.value }))
                }
                placeholder={`Enter ${ch} URL or handle`}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>
          ))}
        </div>

        <div>
          <label htmlFor="competitors" className="block text-xs text-slate-300">
            Competitors (up to 3, comma-separated)
          </label>
          <input
            id="competitors"
            value={competitorsText}
            onChange={(e) => setCompetitorsText(e.target.value)}
            className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
          />
        </div>

        {error && (
          <div role="alert" className="text-xs text-rose-400">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="rounded bg-teal-600 px-5 py-2 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-50"
        >
          {submitting ? "Starting..." : "Execute"}
        </button>
      </form>
    </main>
  );
}
