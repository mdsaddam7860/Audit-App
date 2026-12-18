import { renderRadarChartSvg, renderScoreBarChartSvg } from "./svgCharts.js";
import { sanitizeWhiteLabel, type WhiteLabelSettings } from "./whiteLabel.js";

export interface AgencyFinding {
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | string;
  title: string;
  description: string;
  recommendation: string;
  effort?: "low" | "medium" | "high" | string;
  impact?: "low" | "medium" | "high" | string;
  evidence?: string;
}

export interface AgencyChannel {
  channel: string;
  url?: string;
  title?: string;
  headline?: string;
  socialProof?: string;
  score?: number;
  previousScore?: number;
  status: "PASS" | "WARNING" | "FAIL" | "PARTIAL" | "UNAVAILABLE";
  confidence?: "high" | "medium" | "low";
  dataQualityScore?: number;
  summary: string;
  screenshotDataUri?: string;
  blockedReason?: string;
  findings: AgencyFinding[];
}

export interface CompetitorEntry {
  name: string;
  overallScore: number;
  channels: Record<string, number>;
  gapSummary?: string;
}

export interface AgencyAuditReportPayload {
  auditId: string;
  parentAuditId?: string;
  businessName: string;
  generatedAt: string;
  overallScore: number;
  previousOverallScore?: number;
  confidence?: "high" | "medium" | "low";
  rubricVersion?: string;
  promptVersion?: string;
  model?: string;
  whiteLabel?: Partial<WhiteLabelSettings> | null;
  topFindings?: string[];
  topActions?: string[];
  channels: AgencyChannel[];
  napMatrix?: Array<{
    attribute: string;
    gmb: string;
    instagram: string;
    facebook: string;
    website: string;
    status?: "MATCH" | "MISMATCH" | "MISSING";
  }>;
  competitors?: CompetitorEntry[];
  methodologyNotes?: string[];
  limitations?: string[];
}

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function deltaBadge(current: number, previous?: number): string {
  if (typeof previous !== "number") return "";
  const diff = Math.round(current - previous);
  const sign = diff > 0 ? "+" : "";
  const cls = diff > 0 ? "delta-pos" : diff < 0 ? "delta-neg" : "delta-flat";
  return `<span class="delta ${cls}">${sign}${diff} vs prev</span>`;
}

export function renderAgencyReportHtml(payload: AgencyAuditReportPayload): string {
  const brand = sanitizeWhiteLabel(payload.whiteLabel);
  const scoreBars = payload.channels.map((c) => ({
    label: c.channel.toUpperCase(),
    score: typeof c.score === "number" ? c.score : 0,
  }));
  const barSvg = renderScoreBarChartSvg(scoreBars, {
    primaryColor: brand.primaryColor,
    accentColor: brand.accentColor,
  });
  const radarSvg = renderRadarChartSvg(scoreBars, {
    primaryColor: brand.primaryColor,
    accentColor: brand.accentColor,
  });

  const allFindings = payload.channels.flatMap((c) =>
    (c.findings ?? []).map((f) => ({ ...f, channel: c.channel.toUpperCase() }))
  );

  const quickWins = allFindings.filter(
    (f) => String(f.effort ?? "medium").toLowerCase() === "low"
  );
  const mediumTerm = allFindings.filter(
    (f) => String(f.effort ?? "medium").toLowerCase() === "medium"
  );
  const longTerm = allFindings.filter(
    (f) => String(f.effort ?? "medium").toLowerCase() === "high"
  );

  const napHtml = payload.napMatrix?.length
    ? `<section class="section page-break">
        <h2>7. NAP Consistency Matrix</h2>
        <table>
          <thead><tr><th>Attribute</th><th>GMB</th><th>Instagram</th><th>Facebook</th><th>Website</th><th>Status</th></tr></thead>
          <tbody>
            ${payload.napMatrix
              .map(
                (r) => `<tr>
                  <td><strong>${esc(r.attribute)}</strong></td>
                  <td>${esc(r.gmb)}</td>
                  <td>${esc(r.instagram)}</td>
                  <td>${esc(r.facebook)}</td>
                  <td>${esc(r.website)}</td>
                  <td><span class="badge badge-${esc((r.status ?? "MATCH").toLowerCase())}">${esc(r.status ?? "MATCH")}</span></td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </section>`
    : "";

  const competitorsHtml = payload.competitors?.length
    ? `<section class="section page-break">
        <h2>8. Competitor Benchmark</h2>
        <table>
          <thead><tr><th>Business</th><th>Overall Score</th><th>Gap Summary</th></tr></thead>
          <tbody>
            <tr><td><strong>${esc(payload.businessName)} (You)</strong></td><td>${esc(payload.overallScore)}/100</td><td>Baseline audit</td></tr>
            ${payload.competitors
              .map(
                (c) => `<tr>
                  <td>${esc(c.name)}</td>
                  <td>${esc(c.overallScore)}/100</td>
                  <td>${esc(c.gapSummary ?? "Compared using identical rubric.")}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </section>`
    : "";

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      @page { size: A4; margin: 16mm 14mm; }
      * { box-sizing: border-box; }
      body { font-family: Arial, "Segoe UI", sans-serif; color: #0f172a; font-size: 10px; line-height: 1.5; margin: 0; }
      .cover { border: 1px solid #cbd5e1; border-top: 6px solid ${esc(brand.accentColor)}; border-radius: 8px; padding: 20px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }
      .brand-row { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
      .logo { height: 30px; width: auto; object-fit: contain; }
      .kicker { font-size: 8.5px; letter-spacing: 0.06em; text-transform: uppercase; color: #64748b; font-weight: 700; }
      h1 { margin: 4px 0; font-size: 20px; color: ${esc(brand.primaryColor)}; }
      h2 { margin: 0 0 8px; font-size: 13px; color: ${esc(brand.primaryColor)}; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
      .score-box { background: ${esc(brand.primaryColor)}; color: #fff; padding: 12px 16px; border-radius: 8px; text-align: center; min-width: 110px; }
      .score-num { font-size: 26px; font-weight: 700; line-height: 1.1; }
      .delta { display: inline-block; margin-top: 4px; padding: 2px 6px; border-radius: 999px; font-size: 8px; font-weight: 700; }
      .delta-pos { background: #dcfce7; color: #166534; }
      .delta-neg { background: #fee2e2; color: #991b1b; }
      .delta-flat { background: #e2e8f0; color: #334155; }
      .section { margin-bottom: 14px; }
      .page-break { page-break-before: always; break-before: page; }
      .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 10px; break-inside: avoid; }
      .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: start; }
      .shot { width: 100%; max-height: 220px; object-fit: contain; border: 1px solid #e2e8f0; border-radius: 6px; background: #f8fafc; }
      table { width: 100%; border-collapse: collapse; font-size: 8.8px; }
      th, td { border: 1px solid #cbd5e1; padding: 6px 7px; text-align: left; vertical-align: top; }
      th { background: #f1f5f9; }
      .badge { padding: 2px 7px; border-radius: 999px; font-size: 8px; font-weight: 700; }
      .badge-pass, .badge-match { background: #dcfce7; color: #166534; }
      .badge-warning, .badge-partial, .badge-mismatch { background: #fef3c7; color: #92400e; }
      .badge-fail, .badge-unavailable, .badge-missing { background: #fee2e2; color: #991b1b; }
      .footer-meta { margin-top: 16px; padding-top: 8px; border-top: 1px solid #e2e8f0; font-size: 8px; color: #64748b; display: flex; justify-content: space-between; }
    </style>
  </head>
  <body>
    <header class="cover">
      <div>
        <div class="brand-row">
          ${brand.logoDataUri ? `<img class="logo" src="${brand.logoDataUri}" alt="logo" />` : ""}
          <span class="kicker">${esc(brand.companyName)} · Agency Audit Report</span>
        </div>
        <h1>${esc(payload.businessName)}</h1>
        <div>Audit ID: ${esc(payload.auditId)}${payload.parentAuditId ? ` · Re-audit of ${esc(payload.parentAuditId)}` : ""}</div>
        <div>Generated: ${esc(payload.generatedAt)} · Confidence: ${esc((payload.confidence ?? "medium").toUpperCase())}</div>
      </div>
      <div class="score-box">
        <div class="score-num">${esc(payload.overallScore)}</div>
        <div>/ 100 OVERALL</div>
        ${deltaBadge(payload.overallScore, payload.previousOverallScore)}
      </div>
    </header>

    <section class="section card">
      <h2>2. Executive Summary</h2>
      <div class="two-col">
        <div>
          <strong>Top 5 Findings</strong>
          <ul>${(payload.topFindings ?? allFindings.map((f) => f.title)).slice(0, 5).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        </div>
        <div>
          <strong>Top 5 Actions</strong>
          <ul>${(payload.topActions ?? allFindings.map((f) => f.recommendation)).slice(0, 5).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        </div>
      </div>
    </section>

    <section class="section card">
      <h2>3. Scorecard Overview</h2>
      <div class="two-col">
        <div>${barSvg}</div>
        <div style="text-align:center;">${radarSvg}</div>
      </div>
    </section>

    <section class="section page-break">
      <h2>4–6. Channel Deep Dives</h2>
      ${payload.channels
        .map(
          (ch) => `<div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong>${esc(ch.channel.toUpperCase())}${ch.title ? ` — ${esc(ch.title)}` : ""}</strong>
              <span class="badge badge-${esc(ch.status.toLowerCase())}">${esc(ch.status)}${typeof ch.score === "number" ? ` · ${ch.score}/100` : ""}</span>
            </div>
            <div class="two-col">
              <div>
                <p>${esc(ch.summary)}</p>
                ${ch.blockedReason ? `<p><strong>Collection note:</strong> ${esc(ch.blockedReason)}</p>` : ""}
                <ul>${(ch.findings ?? []).map((f) => `<li><strong>[${esc(f.severity)}] ${esc(f.title)}:</strong> ${esc(f.recommendation)}</li>`).join("")}</ul>
              </div>
              <div>
                ${ch.screenshotDataUri ? `<img class="shot" src="${ch.screenshotDataUri}" alt="${esc(ch.channel)} screenshot" />` : `<div class="card">No screenshot captured</div>`}
              </div>
            </div>
          </div>`
        )
        .join("")}
    </section>

    ${napHtml}
    ${competitorsHtml}

    <section class="section page-break">
      <h2>9. Prioritised Recommendations (30 / 60 / 90-Day Plan)</h2>
      <table>
        <thead><tr><th>Horizon</th><th>Action Items</th></tr></thead>
        <tbody>
          <tr><td><strong>Quick Wins (0–30 Days)</strong></td><td><ul>${(quickWins.length ? quickWins : allFindings.slice(0, 3)).map((f) => `<li>[${esc(f.channel)}] ${esc(f.recommendation)}</li>`).join("")}</ul></td></tr>
          <tr><td><strong>30–60 Days</strong></td><td><ul>${mediumTerm.map((f) => `<li>[${esc(f.channel)}] ${esc(f.recommendation)}</li>`).join("")}</ul></td></tr>
          <tr><td><strong>60–90 Days</strong></td><td><ul>${longTerm.map((f) => `<li>[${esc(f.channel)}] ${esc(f.recommendation)}</li>`).join("")}</ul></td></tr>
        </tbody>
      </table>
    </section>

    <section class="section card">
      <h2>10. Methodology, Data Quality &amp; Limitations</h2>
      <ul>
        ${(payload.methodologyNotes ?? ["Deterministic rubric scoring backed by structured evidence and screenshot inspection."]).map((n) => `<li>${esc(n)}</li>`).join("")}
        ${(payload.limitations ?? []).map((l) => `<li><strong>Limitation:</strong> ${esc(l)}</li>`).join("")}
      </ul>
      <div class="footer-meta">
        <span>${esc(brand.footerText)}</span>
        <span>Rubric: ${esc(payload.rubricVersion ?? "v3.0")} · Prompt: ${esc(payload.promptVersion ?? "v3.0")} · Model: ${esc(payload.model ?? "default")}</span>
      </div>
    </section>
  </body>
</html>`;
}
