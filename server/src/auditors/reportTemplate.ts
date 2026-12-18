export type AuditStatus = "OK" | "PASS" | "WARNING" | "FAIL" | "UNAVAILABLE";

export interface AuditFinding {
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | string;
  title: string;
  detail?: string;
  fix?: string;
}

export interface AuditChannelReport {
  channel: string;
  url?: string;
  title?: string;
  headline?: string;
  socialProof?: string;
  score?: number;
  status: AuditStatus;
  summary: string;
  screenshotDataUri?: string;
  screenshotKey?: string;
  findings: AuditFinding[];
}

export interface NapRow {
  attribute: string;
  gmb: string;
  instagram: string;
  facebook: string;
  website: string;
}

export interface FunnelLeak {
  problem: string;
  impact: string;
  recommendation: string;
  result: string;
}

export interface PriorityIssueRow {
  severity: string;
  channel: string;
  issue: string;
  impact: string;
  action: string;
}

export interface WebsiteDeepDiveSection {
  status?: AuditStatus;
  findings: string[];
  recommendations: string[];
}

export interface AuditReportPayload {
  id?: string;
  auditId?: string;
  businessName?: string;
  generatedAt?: string;
  scopeSummary?: string;
  overallScore: number;
  executiveSummary:
    | string
    | {
        snapshot: string;
        topIssues?: string[];
        verdict?: string;
      };
  channels: Array<
    Partial<AuditChannelReport> & {
      channel: string;
      status: AuditStatus;
      summary?: string;
      findings?: AuditFinding[];
    }
  >;
  napMatrix?: NapRow[];
  websiteDeepDive?: {
    technical: string | WebsiteDeepDiveSection;
    onPage: string | WebsiteDeepDiveSection;
    offPage: string | WebsiteDeepDiveSection;
    uxConversion: string | WebsiteDeepDiveSection;
    security: string | WebsiteDeepDiveSection;
  };
  funnelLeaks?: FunnelLeak[];
  funnelConsistency?: {
    socialLinks: string;
    napAlignment: string;
    messaging: string;
    conversionPathway: string;
  };
  priorityIssues?: PriorityIssueRow[];
  channelScores?: Array<{
    label: string;
    scoreOutOf10: number;
  }>;
  roadmap?: {
    week1: string[];
    week2: string[];
    day30: string[];
    ongoing: string[];
  };
  closingNote?: string;
}

function cleanText(value: unknown): string {
  return String(value ?? "")
    .replace(/\$(\d+(?:\.\d+)?)\s*\/\s*(\d+)\$/g, "$1/$2")
    .replace(/\$(\d+\s*-\s*\d+)\$/g, "$1");
}

function esc(value: unknown): string {
  return cleanText(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeChannelSummary(summary: string, status: AuditStatus): string {
  if (
    status === "UNAVAILABLE" ||
    /503|Service Unavailable|ServerError|gemini-/i.test(summary)
  ) {
    return "Channel data was temporarily unavailable during collection. Re-run this channel to refresh findings.";
  }
  return summary;
}

function statusBadge(status: AuditStatus, score?: number): string {
  const normalized = status === "OK" ? "PASS" : status;
  const scoreText = typeof score === "number" ? ` · ${score}/100` : "";
  return `<span class="badge badge-${esc(normalized.toLowerCase())}">${esc(normalized)}${esc(scoreText)}</span>`;
}

function formatChannelLabel(channel: string): string {
  const key = channel.toLowerCase();
  if (key === "gmb") return "Google Business Profile";
  if (key === "website") return "Website (Live SEO & Layout Audit)";
  if (key === "instagram") return "Instagram Profile";
  if (key === "facebook") return "Facebook Page";
  if (key === "youtube") return "YouTube Channel";
  if (key === "linkedin") return "LinkedIn Page";
  return channel.toUpperCase();
}

function normalizeDeepDive(
  value: string | WebsiteDeepDiveSection | undefined,
  fallbackStatus: AuditStatus = "WARNING"
): WebsiteDeepDiveSection {
  if (!value) {
    return {
      status: fallbackStatus,
      findings: ["No data recorded for this sub-section."],
      recommendations: ["Re-run the website crawl to populate detailed findings."],
    };
  }
  if (typeof value === "string") {
    return {
      status: fallbackStatus,
      findings: [value],
      recommendations: ["Address the items noted above during the next sprint."],
    };
  }
  return {
    status: value.status ?? fallbackStatus,
    findings: value.findings?.length ? value.findings : ["No issues detected."],
    recommendations: value.recommendations?.length
      ? value.recommendations
      : ["Continue monitoring during monthly audits."],
  };
}

export function renderAuditReportHtml(report: AuditReportPayload): string {
  const reportId = report.auditId ?? report.id ?? "audit-report";
  const businessName = report.businessName ?? "Digital Presence Audit";
  const generatedAt = report.generatedAt ?? new Date().toISOString();

  const normalizedExec =
    typeof report.executiveSummary === "string"
      ? {
          snapshot: report.executiveSummary,
          topIssues: [] as string[],
          verdict: "Review channel findings and apply prioritized fixes.",
        }
      : {
          snapshot: report.executiveSummary?.snapshot ?? "",
          topIssues: report.executiveSummary?.topIssues ?? [],
          verdict:
            report.executiveSummary?.verdict ??
            "Review channel findings and apply prioritized fixes.",
        };

  const topIssuesHtml =
    normalizedExec.topIssues.length > 0
      ? `<ol class="priority-ol">${normalizedExec.topIssues
          .slice(0, 5)
          .map((item) => `<li>${esc(item)}</li>`)
          .join("")}</ol>`
      : "";

  const scopeText =
    report.scopeSummary ??
    `Channels covered: ${(report.channels ?? [])
      .map((c) => formatChannelLabel(c.channel))
      .join(", ")}. Technical SEO crawl data, NAP consistency, visual branding, and multi-channel conversion pathways evaluated.`;

  const channelCardsHtml = (report.channels ?? [])
    .map((ch, idx) => {
      const normalizedStatus: AuditStatus = ch.status === "OK" ? "PASS" : ch.status;
      const summary = sanitizeChannelSummary(ch.summary ?? "", normalizedStatus);
      const findings = ch.findings ?? [];

      const structuralList = [
        summary,
        ...findings.map((f) => `${f.title}${f.detail ? `: ${f.detail}` : ""}`),
      ].filter(Boolean);

      const actionList = findings
        .map((f) => f.fix)
        .filter((x): x is string => Boolean(x && x.trim()));

      const shotHtml = ch.screenshotDataUri
        ? `<div class="shot-wrap"><img class="shot" src="${ch.screenshotDataUri}" alt="${esc(ch.channel)} screenshot" /></div>`
        : `<div class="shot-wrap shot-empty">No screenshot captured</div>`;

      return `
        <section class="channel-block page-break-safe">
          <div class="card-header">
            <div>
              <div class="kicker">3.${idx + 1}</div>
              <h3>${esc(formatChannelLabel(ch.channel))}</h3>
              ${ch.url ? `<div class="url">${esc(ch.url)}</div>` : ""}
            </div>
            ${statusBadge(normalizedStatus, ch.score)}
          </div>
          <div class="channel-grid">
            <div class="channel-body">
              <div class="kv-box">
                ${ch.title ? `<div><strong>Title / Handle:</strong> ${esc(ch.title)}</div>` : ""}
                ${ch.headline ? `<div><strong>Headline / Bio:</strong> ${esc(ch.headline)}</div>` : ""}
                ${ch.socialProof ? `<div><strong>Social Proof / Ratings:</strong> ${esc(ch.socialProof)}</div>` : ""}
              </div>
              <div class="subhead">Visual &amp; Structural Audit Findings:</div>
              <ul class="bullet-list">
                ${structuralList.map((item) => `<li>${esc(item)}</li>`).join("")}
              </ul>
              <div class="subhead">Action Recommendations:</div>
              <ul class="bullet-list">
                ${(actionList.length > 0
                  ? actionList
                  : ["Maintain consistent branding and strengthen conversion CTAs."]
                )
                  .map((item) => `<li>${esc(item)}</li>`)
                  .join("")}
              </ul>
            </div>
            ${shotHtml}
          </div>
        </section>
      `;
    })
    .join("");

  const napHtml =
    report.napMatrix && report.napMatrix.length > 0
      ? `
        <section class="section page-break-before">
          <h2>4. Cross-Channel Consistency (NAP, Branding &amp; Messaging)</h2>
          <table>
            <thead>
              <tr>
                <th>Metric / Attribute</th>
                <th>Google Business Profile</th>
                <th>Instagram</th>
                <th>Facebook</th>
                <th>Website</th>
              </tr>
            </thead>
            <tbody>
              ${report.napMatrix
                .map(
                  (r) => `
                  <tr>
                    <td><strong>${esc(r.attribute)}</strong></td>
                    <td>${esc(r.gmb)}</td>
                    <td>${esc(r.instagram)}</td>
                    <td>${esc(r.facebook)}</td>
                    <td>${esc(r.website)}</td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </section>
      `
      : "";

  const deepDiveSections = report.websiteDeepDive
    ? [
        { num: "5.1", title: "Technical SEO", data: normalizeDeepDive(report.websiteDeepDive.technical, "WARNING") },
        { num: "5.2", title: "On-Page SEO", data: normalizeDeepDive(report.websiteDeepDive.onPage, "WARNING") },
        { num: "5.3", title: "Off-Page SEO", data: normalizeDeepDive(report.websiteDeepDive.offPage, "PASS") },
        { num: "5.4", title: "UX & Conversion", data: normalizeDeepDive(report.websiteDeepDive.uxConversion, "WARNING") },
        { num: "5.5", title: "Security & Maintenance", data: normalizeDeepDive(report.websiteDeepDive.security, "PASS") },
      ]
    : [];

  const deepDiveHtml =
    deepDiveSections.length > 0
      ? `
        <section class="section page-break-before">
          <h2>5. Website Deep-Dive (Technical, On-Page, Off-Page &amp; UX)</h2>
          ${deepDiveSections
            .map(
              (s) => `
              <div class="deep-card page-break-safe">
                <div class="card-header">
                  <h3>${esc(s.num)} ${esc(s.title)}</h3>
                  ${statusBadge(s.data.status ?? "WARNING")}
                </div>
                <div class="two-col">
                  <div>
                    <div class="subhead">Findings:</div>
                    <ul class="bullet-list">${s.data.findings.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
                  </div>
                  <div>
                    <div class="subhead">Action Recommendations:</div>
                    <ul class="bullet-list">${s.data.recommendations.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
                  </div>
                </div>
              </div>
            `
            )
            .join("")}
        </section>
      `
      : "";

  const leaksHtml =
    report.funnelLeaks && report.funnelLeaks.length > 0
      ? `
        <section class="section page-break-before">
          <h2>Where You're Losing Enquiries</h2>
          <p class="subtitle">The customer journey is leaking at missing technical and social touchpoints.</p>
          <div class="funnel-flow">
            <div class="step">Local Searches</div>
            <div class="arrow">→</div>
            <div class="step">Website / Profile Visits</div>
            <div class="arrow">→</div>
            <div class="step">Enquiry (Call / WhatsApp)</div>
            <div class="arrow">→</div>
            <div class="step">Consultation Booked</div>
            <div class="arrow">→</div>
            <div class="step">Customer Acquired</div>
          </div>
          <div class="leak-grid">
            ${report.funnelLeaks
              .map(
                (l) => `
                <div class="leak-card page-break-safe">
                  <div class="leak-row"><span class="lbl-red">PROBLEM</span><div>${esc(l.problem)}</div></div>
                  <div class="leak-row"><span class="lbl-amber">IMPACT</span><div>${esc(l.impact)}</div></div>
                  <div class="leak-row"><span class="lbl-blue">RECOMMENDATION</span><div>${esc(l.recommendation)}</div></div>
                  <div class="leak-row"><span class="lbl-green">RESULT</span><div>${esc(l.result)}</div></div>
                </div>
              `
              )
              .join("")}
          </div>
        </section>
      `
      : "";

  const funnelConsistencyHtml = report.funnelConsistency
    ? `
      <section class="section card page-break-safe">
        <h2>6. Funnel Consistency Check</h2>
        <ul class="bullet-list">
          <li><strong>Social Link Destinations:</strong> ${esc(report.funnelConsistency.socialLinks)}</li>
          <li><strong>Phone &amp; NAP Alignment:</strong> ${esc(report.funnelConsistency.napAlignment)}</li>
          <li><strong>Offer &amp; Value Messaging:</strong> ${esc(report.funnelConsistency.messaging)}</li>
          <li><strong>Conversion Pathway Alignment:</strong> ${esc(report.funnelConsistency.conversionPathway)}</li>
        </ul>
      </section>
    `
    : "";

  const priorityTableHtml =
    report.priorityIssues && report.priorityIssues.length > 0
      ? `
        <section class="section page-break-before">
          <h2>7. Priority Issues &amp; Recommendations</h2>
          <table>
            <thead>
              <tr>
                <th>Severity</th>
                <th>Channel</th>
                <th>Issue Description</th>
                <th>Business Impact</th>
                <th>Action Item</th>
              </tr>
            </thead>
            <tbody>
              ${report.priorityIssues
                .map(
                  (row) => `
                  <tr>
                    <td><span class="sev sev-${esc(row.severity.toLowerCase())}">${esc(row.severity)}</span></td>
                    <td>${esc(row.channel)}</td>
                    <td>${esc(row.issue)}</td>
                    <td>${esc(row.impact)}</td>
                    <td>${esc(row.action)}</td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </section>
      `
      : "";

  const scorecardHtml =
    report.channelScores && report.channelScores.length > 0
      ? `
        <section class="section page-break-safe">
          <h2>8. Channel Scorecard (Scale: 0–10)</h2>
          <table class="scorecard">
            <thead>
              <tr>
                ${report.channelScores.map((c) => `<th>${esc(c.label)}</th>`).join("")}
              </tr>
            </thead>
            <tbody>
              <tr>
                ${report.channelScores
                  .map((c) => `<td class="score-cell">${esc(c.scoreOutOf10.toFixed(1))}/10</td>`)
                  .join("")}
              </tr>
            </tbody>
          </table>
        </section>
      `
      : "";

  const roadmapHtml = report.roadmap
    ? `
      <section class="section page-break-safe">
        <h2>9. Recommended Action Roadmap</h2>
        <div class="two-col">
          <div class="road-card">
            <strong>This Week (Immediate 7-Day Fixes)</strong>
            <ul>${(report.roadmap.week1 ?? []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
          <div class="road-card">
            <strong>Next 2 Weeks (14-Day Optimizations)</strong>
            <ul>${(report.roadmap.week2 ?? []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
          <div class="road-card">
            <strong>30-Day Milestone</strong>
            <ul>${(report.roadmap.day30 ?? []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
          <div class="road-card">
            <strong>Ongoing Maintenance</strong>
            <ul>${(report.roadmap.ongoing ?? []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
        </div>
      </section>
    `
    : "";

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      @page { size: A4; margin: 16mm 14mm; }
      * { box-sizing: border-box; }
      body {
        font-family: "Inter", "Segoe UI", Arial, sans-serif;
        color: #0f172a;
        font-size: 10px;
        line-height: 1.5;
        margin: 0;
        background: #ffffff;
      }
      .cover {
        border: 1px solid #cbd5e1;
        border-radius: 10px;
        padding: 18px 20px;
        margin-bottom: 14px;
        background: #f8fafc;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 16px;
      }
      .cover h1 { margin: 4px 0 6px; font-size: 19px; color: #0f172a; }
      .meta { color: #475569; font-size: 9.5px; }
      .score-box {
        text-align: center;
        min-width: 96px;
        padding: 12px 14px;
        border-radius: 10px;
        background: #0f172a;
        color: #ffffff;
      }
      .score-num { font-size: 25px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; }
      .score-lbl { font-size: 8.5px; opacity: 0.85; }
      .section { margin-bottom: 14px; }
      .page-break-before { page-break-before: always; break-before: page; }
      .page-break-safe { break-inside: avoid; page-break-inside: avoid; }
      .card, .deep-card, .channel-block, .road-card {
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        padding: 12px 14px;
        margin-bottom: 10px;
        background: #ffffff;
      }
      .card-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 8px; }
      .kicker { font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; font-weight: 700; }
      h2 { margin: 0 0 8px; font-size: 13.5px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; color: #0f172a; }
      h3 { margin: 0; font-size: 12px; color: #0f172a; }
      .subtitle { color: #475569; margin: -4px 0 10px; }
      .url { color: #334155; font-size: 8.5px; word-break: break-all; margin-top: 2px; }
      .kv-box {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 6px;
        padding: 7px 9px;
        margin-bottom: 8px;
        font-size: 9.2px;
      }
      .channel-grid { display: grid; grid-template-columns: 1.3fr 1fr; gap: 12px; align-items: start; }
      .subhead { font-weight: 700; font-size: 9.5px; margin: 6px 0 3px; color: #1e293b; }
      .bullet-list, .priority-ol { margin: 0 0 6px; padding-left: 16px; }
      .bullet-list li, .priority-ol li { margin-bottom: 3px; overflow-wrap: anywhere; }
      .shot-wrap { border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px; background: #f8fafc; text-align: center; }
      .shot { width: 100%; max-height: 230px; object-fit: contain; display: block; margin: 0 auto; }
      .shot-empty { color: #64748b; padding: 36px 10px; font-size: 9px; }
      .badge { padding: 3px 9px; border-radius: 999px; font-size: 8.5px; font-weight: 700; white-space: nowrap; }
      .badge-pass { background: #dcfce7; color: #166534; }
      .badge-warning { background: #fef3c7; color: #92400e; }
      .badge-fail, .badge-unavailable { background: #fee2e2; color: #991b1b; }
      .sev { font-weight: 700; font-size: 8.5px; }
      .sev-critical, .sev-high { color: #991b1b; }
      .sev-medium { color: #92400e; }
      .sev-low { color: #1e40af; }
      table { width: 100%; border-collapse: collapse; font-size: 8.8px; }
      th, td { border: 1px solid #cbd5e1; padding: 6px 7px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
      th { background: #f1f5f9; font-weight: 700; }
      .scorecard th, .scorecard td { text-align: center; }
      .score-cell { font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; }
      .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
      .two-col ul { margin: 4px 0 0; padding-left: 16px; }
      .funnel-flow {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        margin: 8px 0 12px;
        padding: 8px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 6px;
      }
      .funnel-flow .step { font-weight: 700; font-size: 8.5px; text-align: center; flex: 1; }
      .funnel-flow .arrow { color: #64748b; font-weight: 700; }
      .leak-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
      .leak-card { border: 1px solid #e2e8f0; border-radius: 6px; padding: 9px 10px; background: #f8fafc; }
      .leak-row { margin-bottom: 5px; }
      .leak-row span { font-size: 7.5px; font-weight: 700; letter-spacing: 0.04em; display: inline-block; }
      .lbl-red { color: #991b1b; }
      .lbl-amber { color: #92400e; }
      .lbl-blue { color: #1d4ed8; }
      .lbl-green { color: #166534; }
    </style>
  </head>
  <body>
    <header class="cover">
      <div>
        <div class="kicker">Unified Digital Presence &amp; Website Audit Report</div>
        <h1>${esc(businessName)}</h1>
        <div class="meta">Audit ID: ${esc(reportId)} · Generated: ${esc(generatedAt)}</div>
      </div>
      <div class="score-box">
        <div class="score-num">${esc(report.overallScore)}</div>
        <div class="score-lbl">/ 100 OVERALL</div>
      </div>
    </header>

    <section class="section card page-break-safe">
      <h2>1. Executive Summary</h2>
      <p><strong>Overall Health Snapshot:</strong> ${esc(normalizedExec.snapshot)}</p>
      ${topIssuesHtml ? `<div class="subhead">Top Priority Issues (Ranked by Impact):</div>${topIssuesHtml}` : ""}
      <p><strong>Bottom-Line Verdict:</strong> ${esc(normalizedExec.verdict)}</p>
    </section>

    <section class="section card page-break-safe">
      <h2>2. Audit Scope &amp; Methodology</h2>
      <p>${esc(scopeText)}</p>
    </section>

    <section class="section">
      <h2>3. Channel-by-Channel Findings &amp; Screenshot Inspection</h2>
      ${channelCardsHtml}
    </section>

    ${napHtml}
    ${deepDiveHtml}
    ${leaksHtml}
    ${funnelConsistencyHtml}
    ${priorityTableHtml}
    ${scorecardHtml}
    ${roadmapHtml}

    ${
      report.closingNote
        ? `<section class="section card page-break-safe"><h2>10. Closing Note</h2><p>${esc(report.closingNote)}</p></section>`
        : ""
    }
  </body>
</html>`;
}
