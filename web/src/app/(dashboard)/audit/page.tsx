"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Globe, Instagram, Facebook, MapPin, Youtube, Linkedin, Rocket, Loader2 } from "lucide-react";
import { api, API_URL } from "@/lib/api";

const MODEL_OPTIONS = {
  gemini: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-hydrogen", "gemini-4-neon"],
  openai: ["gpt-6-luna", "gpt-5.6-sol", "gpt-5.6-terra"],
  anthropic: ["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5"],
} as const;

export default function AuditPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"UNIFIED" | "SINGLE">("UNIFIED");
  const [singleChannel, setSingleChannel] = useState<
    "website" | "instagram" | "facebook" | "gmb" | "youtube" | "linkedin"
  >("website");
  const [singleValue, setSingleValue] = useState("");
  const [website, setWebsite] = useState("");
  const [instagram, setInstagram] = useState("");
  const [facebook, setFacebook] = useState("");
  const [gmb, setGmb] = useState("");
  const [youtube, setYoutube] = useState("");
  const [linkedin, setLinkedin] = useState("");

  const [aiProvider, setAiProvider] = useState<keyof typeof MODEL_OPTIONS>("gemini");
  const [aiModel, setAiModel] = useState<string>(MODEL_OPTIONS.gemini[0]);
  const [apiKey, setApiKey] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    setProgress(5);
    setMessage("Queuing audit job...");

    const aiFields = {
      aiProvider,
      aiModel,
      ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
    };

    const payload =
      tab === "UNIFIED"
        ? { type: "UNIFIED", website, instagram, facebook, gmb, youtube, linkedin, ...aiFields }
        : { type: "SINGLE", [singleChannel]: singleValue, ...aiFields };

    try {
      const { data } = await api.post("/api/audits", payload);
      const es = new EventSource(`${API_URL}/api/audits/${data.id}/events`, { withCredentials: true });
      es.onmessage = (ev) => {
        const evt = JSON.parse(ev.data);
        setProgress(evt.percent ?? 0);
        setMessage(evt.message ?? "Processing...");
        if (evt.status === "DONE") {
          es.close();
          router.push(`/audit/${data.id}`);
        } else if (evt.status === "FAILED") {
          es.close();
          setError(evt.message || "Audit failed");
          setSubmitting(false);
        }
      };
      es.onerror = () => {
        es.close();
        router.push(`/audit/${data.id}`);
      };
    } catch (err: any) {
      setError(err?.response?.data?.error || "Failed to start audit");
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Multi-Channel Digital Audit</h1>
        <p className="text-sm text-slate-400 mt-1">
          Powered by Express + Playwright + Multi-AI. Audits run asynchronously and store PDFs privately.
        </p>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab("UNIFIED")}
          className={`px-4 py-2 rounded-xl text-sm font-semibold ${
            tab === "UNIFIED" ? "bg-sky-500 text-slate-950" : "glass-panel text-slate-300"
          }`}
        >
          Unified 6-Channel Audit
        </button>
        <button
          type="button"
          onClick={() => setTab("SINGLE")}
          className={`px-4 py-2 rounded-xl text-sm font-semibold ${
            tab === "SINGLE" ? "bg-sky-500 text-slate-950" : "glass-panel text-slate-300"
          }`}
        >
          Single Channel Audit
        </button>
      </div>

      <form onSubmit={handleSubmit} className="glass-panel rounded-2xl p-6 md:p-8 space-y-6">
        {tab === "UNIFIED" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <label className="space-y-2 block">
              <span className="text-xs font-semibold uppercase text-slate-400 flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-sky-400" /> Website URL
              </span>
              <input
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-700/80 px-4 py-3 text-sm text-white"
              />
            </label>
            <label className="space-y-2 block">
              <span className="text-xs font-semibold uppercase text-slate-400 flex items-center gap-1.5">
                <Instagram className="h-3.5 w-3.5 text-pink-400" /> Instagram
              </span>
              <input
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="@brandhandle"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-700/80 px-4 py-3 text-sm text-white"
              />
            </label>
            <label className="space-y-2 block">
              <span className="text-xs font-semibold uppercase text-slate-400 flex items-center gap-1.5">
                <Facebook className="h-3.5 w-3.5 text-blue-400" /> Facebook
              </span>
              <input
                value={facebook}
                onChange={(e) => setFacebook(e.target.value)}
                placeholder="brandpage or Facebook URL"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-700/80 px-4 py-3 text-sm text-white"
              />
            </label>
            <label className="space-y-2 block">
              <span className="text-xs font-semibold uppercase text-slate-400 flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-emerald-400" /> Google Business Profile
              </span>
              <input
                value={gmb}
                onChange={(e) => setGmb(e.target.value)}
                placeholder="Business Name, City or Maps URL"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-700/80 px-4 py-3 text-sm text-white"
              />
            </label>
            <label className="space-y-2 block">
              <span className="text-xs font-semibold uppercase text-slate-400 flex items-center gap-1.5">
                <Youtube className="h-3.5 w-3.5 text-red-500" /> YouTube Channel
              </span>
              <input
                value={youtube}
                onChange={(e) => setYoutube(e.target.value)}
                placeholder="@channelhandle or YouTube URL"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-700/80 px-4 py-3 text-sm text-white"
              />
            </label>
            <label className="space-y-2 block">
              <span className="text-xs font-semibold uppercase text-slate-400 flex items-center gap-1.5">
                <Linkedin className="h-3.5 w-3.5 text-sky-500" /> LinkedIn Page
              </span>
              <input
                value={linkedin}
                onChange={(e) => setLinkedin(e.target.value)}
                placeholder="company-slug or LinkedIn URL"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-700/80 px-4 py-3 text-sm text-white"
              />
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <select
              value={singleChannel}
              onChange={(e) => setSingleChannel(e.target.value as typeof singleChannel)}
              className="rounded-xl bg-slate-950/70 border border-slate-700/80 px-4 py-3 text-sm text-white"
            >
              <option value="website">Website</option>
              <option value="instagram">Instagram</option>
              <option value="facebook">Facebook</option>
              <option value="gmb">Google Business Profile</option>
              <option value="youtube">YouTube</option>
              <option value="linkedin">LinkedIn</option>
            </select>
            <input
              value={singleValue}
              onChange={(e) => setSingleValue(e.target.value)}
              placeholder="Enter URL or @handle..."
              className="md:col-span-2 rounded-xl bg-slate-950/70 border border-slate-700/80 px-4 py-3 text-sm text-white"
            />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-800">
          <label className="space-y-1.5 block">
            <span className="text-xs font-semibold uppercase text-slate-400">AI Provider</span>
            <select
              value={aiProvider}
              onChange={(e) => {
                const p = e.target.value as keyof typeof MODEL_OPTIONS;
                setAiProvider(p);
                setAiModel(MODEL_OPTIONS[p][0]);
              }}
              className="w-full rounded-xl bg-slate-950/70 border border-slate-700/80 px-3 py-2.5 text-sm text-white"
            >
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic Claude</option>
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-semibold uppercase text-slate-400">Model</span>
            <select
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
              className="w-full rounded-xl bg-slate-950/70 border border-slate-700/80 px-3 py-2.5 text-sm text-white"
            >
              {MODEL_OPTIONS[aiProvider].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs font-semibold uppercase text-slate-400">
              API Key {aiProvider === "gemini" ? "(Optional — uses server key)" : "(Required)"}
            </span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={aiProvider === "gemini" ? "Leave blank for default key" : "sk-..."}
              className="w-full rounded-xl bg-slate-950/70 border border-slate-700/80 px-3 py-2.5 text-sm text-white"
            />
          </label>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
            {error}
          </div>
        )}

        {submitting && (
          <div className="space-y-2">
            <div className="flex justify-between text-xs text-slate-300">
              <span>{message}</span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-indigo-400 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-400 hover:to-indigo-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Running Audit...
            </>
          ) : (
            <>
              <Rocket className="h-4 w-4" /> Execute Audit & Generate PDF
            </>
          )}
        </button>
      </form>
    </div>
  );
}
