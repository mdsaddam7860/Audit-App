"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Download, RotateCcw } from "lucide-react";
import { api, API_URL } from "@/lib/api";

const CHANNEL_LABELS: Record<string, string> = {
  website: "Website",
  gmb: "Google Business Profile",
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube",
  linkedin: "LinkedIn",
};

export default function AuditDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [audit, setAudit] = useState<any>(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (id) api.get(`/api/audits/${id}`).then((res) => setAudit(res.data));
  }, [id]);

  async function handleReaudit() {
    if (!audit) return;
    setRetrying(true);
    try {
      const { data } = await api.post(`/api/audits/${audit.id}/reaudit`, {
        aiProvider: "gemini",
        aiModel: "gemini-3.5-flash-lite",
      });
      router.push(`/audit/${data.id}`);
    } finally {
      setRetrying(false);
    }
  }

  if (!audit) return <div className="text-sm text-slate-400">Loading report...</div>;
  const report = audit.resultJson;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/history" className="text-xs text-sky-400 hover:underline inline-flex items-center gap-1">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to History
          </Link>
          <h1 className="text-2xl font-bold text-white">Audit #{audit.id.slice(0, 8)}</h1>
          <p className="text-xs text-slate-400">
            Status: {audit.status} • Cost: ${Number(audit.estimatedCostUsd || 0).toFixed(4)}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleReaudit}
            disabled={retrying}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm inline-flex items-center gap-2 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            {retrying ? "Starting..." : audit.status === "FAILED" ? "Retry Audit" : "Re-audit"}
          </button>

          {audit.pdfKey && (
            <a
              href={`${API_URL}/api/audits/${audit.id}/pdf`}
              className="px-4 py-2.5 rounded-xl bg-sky-500 text-slate-950 font-semibold text-sm inline-flex items-center gap-2"
            >
              <Download className="h-4 w-4" /> Download PDF
            </a>
          )}
        </div>
      </div>

      {report && (
        <>
          <div className="glass-panel rounded-2xl p-6 flex items-center justify-between gap-6">
            <p className="text-sm text-slate-200 max-w-2xl">{report.executiveSummary}</p>
            <div className="h-24 w-24 rounded-full border-4 border-sky-400 flex flex-col items-center justify-center bg-slate-950/60 shrink-0">
              <span className="text-2xl font-bold text-white">{report.overallScore}</span>
              <span className="text-[10px] text-slate-400">/ 100</span>
            </div>
          </div>

          <div className="space-y-6">
            {report.channels?.map((ch: any, chIdx: number) => {
              const ssUrl = `${API_URL}/api/audits/${audit.id}/screenshots/${ch.channel}.png`;
              const badge = ch.statusBadge || (ch.score >= 75 ? "PASS" : ch.score >= 50 ? "NEEDS_IMPROVEMENT" : "FAIL");
              const badgeClass =
                badge === "PASS"
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                  : badge === "NEEDS_IMPROVEMENT"
                  ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                  : "bg-rose-500/15 text-rose-300 border-rose-500/30";

              return (
                <div key={ch.channel} className="glass-panel rounded-2xl p-6 space-y-5">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                    <h2 className="text-xl font-bold text-white">
                      {chIdx + 1}. {CHANNEL_LABELS[ch.channel] || ch.channel.toUpperCase()}
                    </h2>
                    <div className="flex items-center gap-3">
                      {ch.status === "OK" && (
                        <>
                          <span className="text-sm font-bold text-sky-300">{ch.score}/100</span>
                          <span className={`px-3 py-1 rounded-md text-xs font-bold border ${badgeClass}`}>
                            {badge.replace("_", " ")}
                          </span>
                        </>
                      )}
                      {ch.status === "UNAVAILABLE" && (
                        <span className="px-3 py-1 rounded-md text-xs font-bold bg-amber-500/15 text-amber-300">
                          UNAVAILABLE
                        </span>
                      )}
                    </div>
                  </div>

                  {ch.status === "UNAVAILABLE" ? (
                    <p className="text-sm text-amber-300">Unavailable: {ch.errorReason}</p>
                  ) : (
                    <>
                      {/* Metadata summary bar */}
                      <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                        <div>
                          <span className="font-semibold text-slate-300">Title / Handle: </span>
                          <span className="text-white">{ch.titleHandle || ch.target}</span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-300">Social Proof / Ratings: </span>
                          <span className="text-white">{ch.socialProof || "N/A"}</span>
                        </div>
                        <div className="md:col-span-2">
                          <span className="font-semibold text-slate-300">Headline / Bio: </span>
                          <span className="text-slate-200">{ch.headlineBio || ch.summary}</span>
                        </div>
                      </div>

                      {/* 2-Column Body: Findings & Recommendations on left, Screenshot on right */}
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        <div className="lg:col-span-7 space-y-5">
                          <div>
                            <h3 className="text-sm font-bold text-white mb-2">Visual & Structural Audit Findings:</h3>
                            <ul className="list-disc pl-5 space-y-2 text-sm text-slate-300">
                              {ch.findings?.map((f: any, idx: number) => (
                                <li key={idx}>
                                  <span className="font-semibold text-white">{f.title}:</span> {f.description}
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div>
                            <h3 className="text-sm font-bold text-white mb-2">Action Recommendations:</h3>
                            <ul className="list-disc pl-5 space-y-2 text-sm text-sky-300">
                              {ch.findings?.map((f: any, idx: number) => (
                                <li key={idx}>{f.recommendation}</li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        {ch.screenshotKey && (
                          <div className="lg:col-span-5">
                            <a href={ssUrl} target="_blank" rel="noreferrer" className="block">
                              <img
                                src={ssUrl}
                                alt={`${ch.channel} screenshot`}
                                className="w-full max-h-[480px] object-contain rounded-xl border border-slate-700/70 bg-slate-950 hover:opacity-95 transition"
                              />
                            </a>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
