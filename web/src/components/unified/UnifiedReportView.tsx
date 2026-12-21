"use client";

import React from "react";
import {
  CHANNEL_ORDER,
  asList,
  formatScore,
  type Severity,
  type StatusLabel,
  type UnifiedReport,
  type UnifiedSubSection,
} from "@/lib/unifiedReport";

const STATUS_STYLES: Record<StatusLabel, string> = {
  Pass: "border-emerald-700/60 bg-emerald-950/50 text-emerald-300",
  Warning: "border-amber-700/60 bg-amber-950/50 text-amber-300",
  Fail: "border-rose-700/60 bg-rose-950/50 text-rose-300",
};

const SEVERITY_STYLES: Record<Severity, string> = {
  Critical: "border-rose-600/70 bg-rose-950/60 text-rose-300",
  High: "border-orange-700/60 bg-orange-950/50 text-orange-300",
  Medium: "border-amber-700/60 bg-amber-950/50 text-amber-300",
  Low: "border-emerald-700/60 bg-emerald-950/50 text-emerald-300",
};

const FUNNEL_WIDTHS = ["100%", "84%", "68%", "52%", "38%"];

function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_STYLES[status as StatusLabel] ?? STATUS_STYLES.Warning;
  return (
    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${cls}`}>
      {status || "Warning"}
    </span>
  );
}

function SectionCard({
  number,
  title,
  children,
}: {
  number?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
      <h2 className="flex items-baseline gap-2 border-b border-slate-800 pb-2 text-base font-semibold text-white">
        {number && <span className="font-mono text-xs text-sky-400">{number}</span>}
        {title}
      </h2>
      {children}
    </section>
  );
}

function BulletList({ items, empty }: { items: string[]; empty?: string }) {
  if (!items.length) return empty ? <p className="text-xs text-slate-500">{empty}</p> : null;
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-slate-200">
      {items.map((item, i) => (
        <li key={`${i}-${item.slice(0, 24)}`}>{item}</li>
      ))}
    </ul>
  );
}

function scoreTone(score: number): string {
  if (score >= 8) return "text-emerald-300";
  if (score >= 5) return "text-amber-300";
  return "text-rose-300";
}

function ScoreRing({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = Math.max(0, Math.min(1, max ? value / max : 0));
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-28 w-28 shrink-0" role="img" aria-label={`${label}: ${formatScore(value)} of ${max}`}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" className="stroke-slate-800" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          className="stroke-sky-400"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold tabular-nums text-white">{formatScore(value)}</span>
        <span className="text-[10px] uppercase tracking-wide text-slate-400">/ {max}</span>
      </div>
    </div>
  );
}

function SubSectionCard({ sub }: { sub: UnifiedSubSection }) {
  const findings = asList(sub.findings);
  const recs = asList(sub.recommendations);
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-white">{sub.title}</h3>
        <StatusBadge status={sub.status} />
      </div>
      <div>
        <p className="mb-1 text-xs font-semibold uppercase text-slate-400">Findings</p>
        <BulletList items={findings} empty="No major defects detected." />
      </div>
      <div>
        <p className="mb-1 text-xs font-semibold uppercase text-slate-400">Recommendations</p>
        <BulletList items={recs} empty="Maintain current standard." />
      </div>
    </div>
  );
}

export interface UnifiedReportViewProps {
  report: UnifiedReport;
  /** Audit-level 0-100 score stored by the backend. */
  overallScore?: number | null;
  /** e.g. "http://localhost:4000/api" — used to load private channel screenshots. */
  apiBase: string;
  auditId: string;
}

export function UnifiedReportView({ report, overallScore, apiBase, auditId }: UnifiedReportViewProps) {
  const sc = report.scorecard;
  const scoreTiles: Array<{ key: string; label: string; value: number }> = [
    { key: "gmb", label: "Google Business", value: sc.gmb_score },
    { key: "instagram", label: "Instagram", value: sc.instagram_score },
    { key: "facebook", label: "Facebook", value: sc.facebook_score },
    { key: "website", label: "Website", value: sc.website_score },
  ];

  const screenshotKeys = new Set(Object.keys(report.screenshot_web_urls ?? {}));
  const channelKeys = [
    ...CHANNEL_ORDER.filter((k) => report.channel_findings[k]),
    ...Object.keys(report.channel_findings).filter((k) => !(CHANNEL_ORDER as readonly string[]).includes(k)),
  ];

  const deep = report.website_deep_dive ?? {};
  const deepSections = [
    deep.technical_seo,
    deep.on_page_seo,
    deep.off_page_seo,
    deep.ux_conversion,
    deep.security_maintenance,
  ].filter((s): s is UnifiedSubSection => Boolean(s && s.title));

  const stages =
    report.enquiry_leakage?.funnel_stages?.length >= 5
      ? report.enquiry_leakage.funnel_stages
      : [
          "Local Searches",
          "Website / Profile Visits",
          "Enquiry (Call / WhatsApp)",
          "Consultation Booked",
          "Enrolled / Customer Acquired",
        ];

  const funnel = report.funnel_consistency;
  const roadmap = report.roadmap;
  const roadmapCols: Array<{ title: string; items: string[] }> = [
    { title: "This Week", items: asList(roadmap?.this_week) },
    { title: "Next 2 Weeks", items: asList(roadmap?.two_weeks) },
    { title: "30-Day Milestone", items: asList(roadmap?.thirty_days) },
    { title: "Ongoing", items: asList(roadmap?.ongoing) },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Executive summary */}
      <SectionCard number="01" title="Executive Summary">
        {report.executive_summary.health_snapshot && (
          <p className="text-sm text-slate-200">
            <span className="font-semibold text-white">Health snapshot: </span>
            {report.executive_summary.health_snapshot}
          </p>
        )}
        <div>
          <p className="mb-1 text-xs font-semibold uppercase text-slate-400">Top priority issues</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-200">
            {asList(report.executive_summary.top_5_issues).map((issue, i) => (
              <li key={`${i}-${issue.slice(0, 24)}`}>{issue}</li>
            ))}
          </ol>
        </div>
        {report.executive_summary.bottom_line_verdict && (
          <div className="rounded-lg border-l-4 border-emerald-500 bg-emerald-950/30 px-4 py-3 text-sm text-slate-100">
            <span className="font-semibold text-emerald-300">Bottom line: </span>
            {report.executive_summary.bottom_line_verdict}
          </div>
        )}
      </SectionCard>

      {/* 2. Scope */}
      {report.scope_and_methodology && (
        <SectionCard number="02" title="Audit Scope & Methodology">
          <p className="text-sm text-slate-200">{report.scope_and_methodology}</p>
          {asList(report.skipped_channels).length > 0 && (
            <p className="text-xs text-amber-300">
              Not covered by the unified engine: {asList(report.skipped_channels).join(", ")}.
            </p>
          )}
        </SectionCard>
      )}

      {/* 3. Channel findings */}
      <SectionCard number="03" title="Channel-by-Channel Findings">
        <div className="space-y-4">
          {channelKeys.map((key) => {
            const ch = report.channel_findings[key];
            const hasShot = screenshotKeys.has(key);
            return (
              <article key={key} className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                <header className="mb-3 flex items-center justify-between gap-2 border-b border-dashed border-slate-800 pb-2">
                  <h3 className="text-sm font-semibold text-white">{ch.channel_name || key.toUpperCase()}</h3>
                  <StatusBadge status={ch.status} />
                </header>
                <dl className="mb-3 grid gap-2 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-400">Title / Handle</dt>
                    <dd className="text-slate-100">{ch.title_or_handle || "N/A"}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Social proof / Ratings</dt>
                    <dd className="text-slate-100">{ch.followers_or_reviews || "N/A"}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-400">Headline / Bio</dt>
                    <dd className="text-slate-100">{ch.headline_or_bio || "N/A"}</dd>
                  </div>
                </dl>
                <div className="flex flex-col gap-4 md:flex-row">
                  <div className="flex-1 space-y-3">
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase text-slate-400">Findings</p>
                      <BulletList items={asList(ch.findings)} empty="No critical defects detected." />
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase text-slate-400">Recommendations</p>
                      <BulletList items={asList(ch.recommendations)} empty="Maintain current standard." />
                    </div>
                  </div>
                  {hasShot && (
                    <div className="w-full shrink-0 md:w-56">
                      <div className="max-h-72 overflow-auto rounded-lg border border-slate-700 bg-black">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`${apiBase}/audits/${encodeURIComponent(auditId)}/screenshots/${encodeURIComponent(key)}.png`}
                          alt={`${ch.channel_name || key} capture`}
                          loading="lazy"
                          className="block w-full"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </SectionCard>

      {/* 4. Consistency */}
      {report.consistency_table?.length > 0 && (
        <SectionCard number="04" title="Cross-Channel Consistency (NAP, Branding & Messaging)">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-left text-slate-300">
                  <th className="border border-slate-800 px-3 py-2">Metric</th>
                  <th className="border border-slate-800 px-3 py-2">Google Business</th>
                  <th className="border border-slate-800 px-3 py-2">Instagram</th>
                  <th className="border border-slate-800 px-3 py-2">Facebook</th>
                  <th className="border border-slate-800 px-3 py-2">Website</th>
                </tr>
              </thead>
              <tbody>
                {report.consistency_table.map((row, i) => (
                  <tr key={`${row.metric}-${i}`} className="align-top text-slate-200">
                    <td className="border border-slate-800 px-3 py-2 font-semibold text-white">{row.metric}</td>
                    <td className="border border-slate-800 px-3 py-2">{row.gmb}</td>
                    <td className="border border-slate-800 px-3 py-2">{row.instagram}</td>
                    <td className="border border-slate-800 px-3 py-2">{row.facebook}</td>
                    <td className="border border-slate-800 px-3 py-2">{row.website}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* 5. Website deep dive */}
      {deepSections.length > 0 && (
        <SectionCard number="05" title="Website Deep-Dive">
          <div className="grid gap-4 lg:grid-cols-2">
            {deepSections.map((sub) => (
              <SubSectionCard key={sub.title} sub={sub} />
            ))}
          </div>
        </SectionCard>
      )}

      {/* Where you're losing enquiries */}
      {report.enquiry_leakage && (
        <SectionCard title="Where You're Losing Enquiries">
          {report.enquiry_leakage.subtitle && (
            <p className="text-sm italic text-slate-400">{report.enquiry_leakage.subtitle}</p>
          )}
          <div className="flex flex-col items-center gap-1.5" aria-label="Enquiry funnel">
            {stages.slice(0, 5).map((stage, i) => (
              <div
                key={`${stage}-${i}`}
                style={{ width: FUNNEL_WIDTHS[i], opacity: 1 - i * 0.1 }}
                className="rounded bg-teal-700 px-3 py-2 text-center text-xs font-semibold text-white"
              >
                {stage}
              </div>
            ))}
          </div>
          {report.enquiry_leakage.caption && (
            <p className="text-center text-[11px] italic text-slate-500">{report.enquiry_leakage.caption}</p>
          )}
          <div className="grid gap-3 lg:grid-cols-3">
            {(report.enquiry_leakage.cards ?? []).map((card, i) => (
              <div
                key={`${i}-${card.problem.slice(0, 20)}`}
                className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs"
              >
                <div>
                  <p className="font-bold tracking-wide text-rose-400">PROBLEM</p>
                  <p className="text-slate-200">{card.problem}</p>
                </div>
                <div>
                  <p className="font-bold tracking-wide text-orange-400">IMPACT</p>
                  <p className="text-slate-200">{card.impact}</p>
                </div>
                <div>
                  <p className="font-bold tracking-wide text-sky-400">RECOMMENDATION</p>
                  <p className="text-slate-200">{card.recommendation}</p>
                </div>
                <div>
                  <p className="font-bold tracking-wide text-emerald-400">RESULT</p>
                  <p className="text-slate-200">{card.result}</p>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* 6. Funnel consistency */}
      {funnel && (
        <SectionCard number="06" title="Funnel Consistency Check">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {[
              ["Social link destinations", funnel.social_links_land_on_live_site],
              ["Phone & NAP alignment", funnel.phone_number_match],
              ["Offer & value messaging", funnel.offer_messaging_consistency],
              ["Conversion pathway alignment", funnel.conversion_pathway_alignment],
            ].map(([label, text]) => (
              <div key={label} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <dt className="text-xs font-semibold uppercase text-slate-400">{label}</dt>
                <dd className="mt-1 text-slate-200">{text || "N/A"}</dd>
              </div>
            ))}
          </dl>
        </SectionCard>
      )}

      {/* 7. Priority issues */}
      {report.priority_issues?.length > 0 && (
        <SectionCard number="07" title="Priority Issues & Recommendations">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-left text-slate-300">
                  <th className="border border-slate-800 px-3 py-2">Severity</th>
                  <th className="border border-slate-800 px-3 py-2">Channel</th>
                  <th className="border border-slate-800 px-3 py-2">Issue</th>
                  <th className="border border-slate-800 px-3 py-2">Business impact</th>
                  <th className="border border-slate-800 px-3 py-2">Action item</th>
                </tr>
              </thead>
              <tbody>
                {report.priority_issues.map((item, i) => (
                  <tr key={`${i}-${item.issue_description.slice(0, 20)}`} className="align-top text-slate-200">
                    <td className="border border-slate-800 px-3 py-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                          SEVERITY_STYLES[item.severity] ?? SEVERITY_STYLES.Medium
                        }`}
                      >
                        {item.severity}
                      </span>
                    </td>
                    <td className="border border-slate-800 px-3 py-2 font-semibold text-white">{item.channel}</td>
                    <td className="border border-slate-800 px-3 py-2">{item.issue_description}</td>
                    <td className="border border-slate-800 px-3 py-2">{item.business_impact}</td>
                    <td className="border border-slate-800 px-3 py-2">{item.action_item}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* 8. Scorecard */}
      <SectionCard number="08" title="Channel Scorecard (0 – 10)">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <ScoreRing value={sc.overall_presence_score} max={10} label="Overall presence score" />
          <div className="grid flex-1 grid-cols-2 gap-3 lg:grid-cols-4">
            {scoreTiles.map((t) => (
              <div key={t.key} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <p className="text-[11px] uppercase text-slate-400">{t.label}</p>
                <p className={`mt-1 text-2xl font-bold tabular-nums ${scoreTone(t.value)}`}>
                  {formatScore(t.value)}
                  <span className="text-xs font-normal text-slate-500"> /10</span>
                </p>
              </div>
            ))}
          </div>
        </div>
        {typeof overallScore === "number" && (
          <p className="text-xs text-slate-400">
            Overall presence score: <span className="font-mono text-slate-200">{overallScore}/100</span>
          </p>
        )}
      </SectionCard>

      {/* 9. Roadmap */}
      <SectionCard number="09" title="Recommended Action Roadmap">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {roadmapCols.map((col) => (
            <div key={col.title} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <h3 className="mb-2 text-xs font-semibold uppercase text-sky-300">{col.title}</h3>
              <BulletList items={col.items} empty="Nothing scheduled." />
            </div>
          ))}
        </div>
      </SectionCard>

      {/* 10. Closing */}
      {report.closing_note && (
        <SectionCard number="10" title="Closing Note">
          <p className="text-sm text-slate-200">{report.closing_note}</p>
        </SectionCard>
      )}
    </div>
  );
}
