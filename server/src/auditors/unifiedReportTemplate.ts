import type { Branding } from "../lib/settings.js";
import type { UnifiedAuditReportJson } from "./unifiedEngineClient.js";

const esc = (v: unknown): string =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const list = (items: unknown, empty: string): string => {
  const arr = Array.isArray(items) ? items.filter((i) => typeof i === "string" && i.trim()) : [];
  return arr.length ? `<ul>${arr.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : `<p class="muted">${esc(empty)}</p>`;
};

const safeColor = (c: string, fallback: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : fallback);
const num = (n: unknown): number => (Number.isFinite(Number(n)) ? Number(n) : 0);
const fmt = (n: unknown): string => (Math.round(num(n) * 10) / 10).toString();

const badge = (status: string): string => {
  const k = String(status || "Warning").toLowerCase();
  const cls = k === "pass" ? "pass" : k === "fail" ? "fail" : "warn";
  return `<span class="badge ${cls}">${esc(status || "Warning")}</span>`;
};

const sevBadge = (sev: string): string =>
  `<span class="badge sev-${esc(String(sev || "Medium").toLowerCase())}">${esc(sev || "Medium")}</span>`;

export interface UnifiedTemplateInput {
  report: UnifiedAuditReportJson;
  branding: Branding;
  /** channel key -> data:image URI */
  screenshots: Record<string, string>;
  overallScore100?: number;
}

export function renderUnifiedReportHtml({ report, branding, screenshots, overallScore100 }: UnifiedTemplateInput): string {
  const primary = safeColor(branding.primaryColor, "#0f172a");
  const accent = safeColor(branding.accentColor, "#0d9488");
  const sc = report.scorecard ?? ({} as UnifiedAuditReportJson["scorecard"]);
  const overall = num(sc.overall_presence_score);
  const ring = 2 * Math.PI * 42;
  const ringDash = `${(Math.max(0, Math.min(10, overall)) / 10) * ring} ${ring}`;
  const biz = report.business_name || "Digital Asset";
  const es = report.executive_summary ?? { health_snapshot: "", top_5_issues: [], bottom_line_verdict: "" };

  const channelOrder = ["gmb", "instagram", "facebook", "website"];
  const keys = [
    ...channelOrder.filter((k) => report.channel_findings?.[k]),
    ...Object.keys(report.channel_findings ?? {}).filter((k) => !channelOrder.includes(k)),
  ];
  const channelTitles: Record<string, string> = {
    gmb: "Google Business Profile",
    instagram: "Instagram Profile",
    facebook: "Facebook Page",
    website: "Website (Live SEO & Layout)",
  };

  const channels = keys
    .map((k, i) => {
      const c = report.channel_findings[k];
      const shot = screenshots[k];
      return `
      <article class="card channel">
        <header class="card-head">
          <h3><span class="idx">3.${i + 1}</span> ${esc(channelTitles[k] ?? c.channel_name ?? k)}</h3>${badge(c.status)}
        </header>
        <dl class="meta">
          <div><dt>Title / Handle</dt><dd>${esc(c.title_or_handle || "N/A")}</dd></div>
          <div><dt>Social proof / Ratings</dt><dd>${esc(c.followers_or_reviews || "N/A")}</dd></div>
          <div class="wide"><dt>Headline / Bio</dt><dd>${esc(c.headline_or_bio || "N/A")}</dd></div>
        </dl>
        <div class="split">
          <div class="grow">
            <h4>Findings</h4>${list(c.findings, "No critical defects detected.")}
            <h4>Recommendations</h4>${list(c.recommendations, "Maintain current standard.")}
          </div>
          ${shot ? `<div class="shot"><img src="${shot}" alt="${esc(k)} capture"/></div>` : ""}
        </div>
      </article>`;
    })
    .join("");

  const consistency = (report.consistency_table ?? [])
    .map(
      (r) => `<tr><th scope="row">${esc(r.metric)}</th><td>${esc(r.gmb)}</td><td>${esc(r.instagram)}</td><td>${esc(r.facebook)}</td><td>${esc(r.website)}</td></tr>`
    )
    .join("");

  const dd = report.website_deep_dive ?? ({} as UnifiedAuditReportJson["website_deep_dive"]);
  const deep = [dd.technical_seo, dd.on_page_seo, dd.off_page_seo, dd.ux_conversion, dd.security_maintenance]
    .filter(Boolean)
    .map(
      (s) => `
      <div class="card sub">
        <header class="card-head"><h3>${esc(s.title)}</h3>${badge(s.status)}</header>
        <h4>Findings</h4>${list(s.findings, "No major defects detected.")}
        <h4>Recommendations</h4>${list(s.recommendations, "Maintain current standard.")}
      </div>`
    )
    .join("");

  const el = report.enquiry_leakage ?? { subtitle: "", funnel_stages: [], caption: "", cards: [] };
  const stages =
    el.funnel_stages?.length >= 5
      ? el.funnel_stages
      : ["Local Searches", "Website / Profile Visits", "Enquiry (Call / WhatsApp)", "Consultation Booked", "Customer Acquired"];
  const widths = [100, 84, 68, 52, 38];
  const funnel = stages
    .slice(0, 5)
    .map((s, i) => `<div class="stage" style="width:${widths[i]}%;opacity:${1 - i * 0.1}">${esc(s)}</div>`)
    .join("");
  const leakCards = (el.cards ?? [])
    .map(
      (c) => `
      <div class="leak">
        <b class="l-prob">PROBLEM</b><p>${esc(c.problem)}</p>
        <b class="l-imp">IMPACT</b><p>${esc(c.impact)}</p>
        <b class="l-rec">RECOMMENDATION</b><p>${esc(c.recommendation)}</p>
        <b class="l-res">RESULT</b><p>${esc(c.result)}</p>
      </div>`
    )
    .join("");

  const fc = report.funnel_consistency ?? ({} as UnifiedAuditReportJson["funnel_consistency"]);
  const funnelRows: Array<[string, string]> = [
    ["Social link destinations", fc.social_links_land_on_live_site],
    ["Phone & NAP alignment", fc.phone_number_match],
    ["Offer & value messaging", fc.offer_messaging_consistency],
    ["Conversion pathway alignment", fc.conversion_pathway_alignment],
  ];

  const issues = (report.priority_issues ?? [])
    .map(
      (i) => `<tr><td>${sevBadge(i.severity)}</td><td><b>${esc(i.channel)}</b></td><td>${esc(i.issue_description)}</td><td>${esc(i.business_impact)}</td><td>${esc(i.action_item)}</td></tr>`
    )
    .join("");

  const tiles: Array<[string, number]> = [
    ["Google Business", num(sc.gmb_score)],
    ["Instagram", num(sc.instagram_score)],
    ["Facebook", num(sc.facebook_score)],
    ["Website", num(sc.website_score)],
  ];
  const tone = (n: number) => (n >= 8 ? "#15803d" : n >= 5 ? "#b45309" : "#b91c1c");
  const scoreTiles = tiles
    .map(
      ([label, v]) => `<div class="tile"><span>${label}</span><b style="color:${tone(v)}">${fmt(v)}<small>/10</small></b>
        <div class="bar"><i style="width:${Math.max(0, Math.min(10, v)) * 10}%;background:${tone(v)}"></i></div></div>`
    )
    .join("");

  const rm = report.roadmap ?? { this_week: [], two_weeks: [], thirty_days: [], ongoing: [] };
  const roadmap = (
    [
      ["This week", rm.this_week],
      ["Next 2 weeks", rm.two_weeks],
      ["30-day milestone", rm.thirty_days],
      ["Ongoing", rm.ongoing],
    ] as Array<[string, string[]]>
  )
    .map(([t, items]) => `<div class="road"><h4>${t}</h4>${list(items, "Nothing scheduled.")}</div>`)
    .join("");

  const contact = [branding.website, branding.supportEmail, branding.contactPhone].filter(Boolean).map(esc).join(" · ");

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(report.report_title)}</title>
<style>
  @page { size: A4; margin: 16mm 0 16mm 0; }
  :root { --primary:${primary}; --accent:${accent}; --ink:#1e293b; --muted:#64748b; --line:#e2e8f0; --soft:#f8fafc; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: 'Segoe UI', Helvetica, Arial, sans-serif; color:var(--ink); font-size:11.5px; line-height:1.5; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .hero { background:linear-gradient(135deg,var(--primary),color-mix(in srgb,var(--primary) 70%,#000)); color:#fff; padding:26px 28px; border-bottom:5px solid var(--accent); display:flex; justify-content:space-between; align-items:center; gap:20px; }
  .hero .eyebrow { text-transform:uppercase; letter-spacing:.12em; font-size:10px; color:var(--accent); font-weight:700; filter:brightness(1.6); }
  .hero h1 { margin:6px 0 4px; font-size:24px; line-height:1.2; }
  .hero p { margin:0; color:#cbd5e1; font-size:11.5px; }
  .hero .logo { max-height:34px; max-width:160px; margin-bottom:8px; display:block; }
  .gauge { position:relative; width:104px; height:104px; flex:none; }
  .gauge svg { transform:rotate(-90deg); width:104px; height:104px; }
  .gauge .c { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; }
  .gauge .c b { font-size:26px; } .gauge .c span { font-size:9px; color:#94a3b8; text-transform:uppercase; }
  main { padding:18px 28px 24px; }
  section { margin-bottom:18px; }
  h2 { font-size:15px; color:var(--primary); margin:0 0 10px; padding-bottom:5px; border-bottom:2px solid var(--accent); break-after:avoid; }
  h2 .n { color:var(--accent); font-family:ui-monospace,Menlo,monospace; font-size:12px; margin-right:6px; }
  h3 { margin:0; font-size:13px; color:var(--primary); } h4 { margin:10px 0 3px; font-size:10px; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); }
  ul { margin:2px 0 0; padding-left:18px; } li { margin-bottom:2px; }
  p { margin:4px 0; } .muted { color:var(--muted); font-style:italic; }
  .card { border:1px solid var(--line); border-radius:8px; padding:12px 14px; margin-bottom:10px; background:var(--soft); }
  .card-head { display:flex; justify-content:space-between; align-items:center; gap:10px; border-bottom:1px dashed #cbd5e1; padding-bottom:6px; margin-bottom:8px; break-after:avoid; }
  .idx { color:var(--accent); font-family:ui-monospace,Menlo,monospace; margin-right:4px; }
  .badge { display:inline-block; padding:2px 9px; border-radius:99px; font-size:9.5px; font-weight:800; text-transform:uppercase; border:1px solid; white-space:nowrap; }
  .badge.pass { background:#dcfce7; color:#166534; border-color:#86efac; } .badge.warn { background:#fef3c7; color:#92400e; border-color:#fcd34d; } .badge.fail { background:#fee2e2; color:#991b1b; border-color:#fca5a5; }
  .badge.sev-critical { background:#991b1b; color:#fff; border-color:#991b1b; } .badge.sev-high { background:#fed7aa; color:#9a3412; border-color:#fdba74; } .badge.sev-medium { background:#fef3c7; color:#92400e; border-color:#fcd34d; } .badge.sev-low { background:#dcfce7; color:#166534; border-color:#86efac; }
  .meta { display:grid; grid-template-columns:1fr 1fr; gap:6px 14px; background:#fff; border:1px solid var(--line); border-radius:6px; padding:8px 10px; margin:0 0 8px; }
  .meta dt { font-size:9px; text-transform:uppercase; color:var(--muted); } .meta dd { margin:0; } .meta .wide { grid-column:1/-1; }
  .split { display:flex; gap:14px; align-items:flex-start; } .grow { flex:1; min-width:0; }
  .shot { width:190px; flex:none; border:1px solid #cbd5e1; border-radius:6px; overflow:hidden; background:#0f172a; max-height:300px; } .shot img { width:100%; display:block; }
  table { width:100%; border-collapse:collapse; font-size:10px; } th,td { border:1px solid #cbd5e1; padding:5px 7px; text-align:left; vertical-align:top; }
  thead th { background:var(--primary); color:#fff; font-weight:700; } tbody tr:nth-child(even) { background:var(--soft); } tbody th { background:#f1f5f9; color:var(--primary); }
  tr { break-inside:avoid; }
  .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:10px; } .sub { margin:0; }
  .verdict { border-left:4px solid var(--accent); background:#f0fdfa; padding:9px 13px; border-radius:4px; margin-top:8px; }
  .funnel { display:flex; flex-direction:column; align-items:center; gap:4px; margin:8px 0 4px; } .stage { background:var(--accent); color:#fff; text-align:center; font-weight:700; font-size:10.5px; padding:6px 8px; border-radius:4px; }
  .caption { text-align:center; color:var(--muted); font-style:italic; font-size:9.5px; margin-bottom:10px; }
  .leaks { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; } .leak { background:var(--soft); border:1px solid var(--line); border-radius:6px; padding:9px; font-size:10px; break-inside:avoid; }
  .leak b { display:block; font-size:8.5px; letter-spacing:.06em; margin-top:4px; } .leak p { margin:1px 0 4px; }
  .l-prob{color:#dc2626}.l-imp{color:#ea580c}.l-rec{color:#2563eb}.l-res{color:#16a34a}
  .tiles { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; } .tile { border:1px solid var(--line); border-radius:8px; padding:9px 11px; background:var(--soft); }
  .tile span { display:block; font-size:9px; text-transform:uppercase; color:var(--muted); } .tile b { font-size:22px; } .tile small { font-size:10px; color:var(--muted); font-weight:400; }
  .bar { height:5px; background:#e2e8f0; border-radius:9px; margin-top:5px; overflow:hidden; } .bar i { display:block; height:100%; }
  .roads { display:grid; grid-template-columns:1fr 1fr; gap:10px; } .road { border:1px solid var(--line); border-top:3px solid var(--accent); border-radius:6px; padding:8px 11px; background:var(--soft); break-inside:avoid; } .road h4 { margin-top:0; color:var(--primary); }
  .fine { margin-top:14px; padding-top:8px; border-top:1px solid var(--line); color:var(--muted); font-size:9.5px; }
</style></head><body>
<div class="hero">
  <div>
    ${branding.logoUrl ? `<img class="logo" src="${esc(branding.logoUrl)}" alt="">` : ""}
    <div class="eyebrow">${esc(branding.companyName)} · Unified Digital Presence &amp; Website Audit</div>
    <h1>${esc(biz)}</h1>
    <p>${esc(report.report_title)} · Generated ${esc(report.timestamp)}</p>
    ${branding.tagline ? `<p>${esc(branding.tagline)}</p>` : ""}
  </div>
  <div class="gauge"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="none" stroke="#ffffff33" stroke-width="9"/><circle cx="50" cy="50" r="42" fill="none" stroke="${accent}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${ringDash}"/></svg>
    <div class="c"><b>${fmt(overall)}</b><span>/ 10 overall${typeof overallScore100 === "number" ? ` · ${overallScore100}/100` : ""}</span></div></div>
</div>
<main>
<section><h2><span class="n">01</span>Executive Summary</h2>
  <p><b>Overall health snapshot:</b> ${esc(es.health_snapshot)}</p>
  <h4>Top priority issues (ranked by impact)</h4><ol>${(es.top_5_issues ?? []).map((i) => `<li>${esc(i)}</li>`).join("")}</ol>
  <div class="verdict"><b>Bottom-line verdict:</b> ${esc(es.bottom_line_verdict)}</div></section>
<section><h2><span class="n">02</span>Audit Scope &amp; Methodology</h2><p>${esc(report.scope_and_methodology)}</p></section>
<section><h2><span class="n">03</span>Channel-by-Channel Findings &amp; Screenshot Inspection</h2>${channels}</section>
${consistency ? `<section><h2><span class="n">04</span>Cross-Channel Consistency (NAP, Branding &amp; Messaging)</h2>
  <table><thead><tr><th>Metric</th><th>Google Business</th><th>Instagram</th><th>Facebook</th><th>Website</th></tr></thead><tbody>${consistency}</tbody></table></section>` : ""}
${deep ? `<section><h2><span class="n">05</span>Website Deep-Dive (Technical, On-Page, Off-Page &amp; UX)</h2><div class="grid2">${deep}</div></section>` : ""}
<section><h2>Where You're Losing Enquiries</h2><p class="muted">${esc(el.subtitle)}</p><div class="funnel">${funnel}</div><div class="caption">${esc(el.caption)}</div><div class="leaks">${leakCards}</div></section>
<section><h2><span class="n">06</span>Funnel Consistency Check</h2>
  <table><tbody>${funnelRows.map(([l, t]) => `<tr><th scope="row" style="width:24%">${l}</th><td>${esc(t || "N/A")}</td></tr>`).join("")}</tbody></table></section>
${issues ? `<section><h2><span class="n">07</span>Priority Issues &amp; Recommendations</h2>
  <table><thead><tr><th>Severity</th><th>Channel</th><th>Issue</th><th>Business impact</th><th>Action item</th></tr></thead><tbody>${issues}</tbody></table></section>` : ""}
<section><h2><span class="n">08</span>Channel Scorecard (0 – 10)</h2><div class="tiles">${scoreTiles}</div></section>
<section><h2><span class="n">09</span>Recommended Action Roadmap</h2><div class="roads">${roadmap}</div></section>
<section><h2><span class="n">10</span>Closing Note</h2><p>${esc(report.closing_note)}</p>
  <div class="fine">${esc(branding.reportDisclaimer)}${contact ? `<br>${contact}` : ""}${branding.address ? `<br>${esc(branding.address)}` : ""}</div></section>
</main></body></html>`;
}
