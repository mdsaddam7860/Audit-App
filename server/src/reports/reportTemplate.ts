export function escapeHtml(input: string): string {
    return input
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

export function renderAuditReportHtml(audit: {
    id: string;
    businessName: string;
    generatedAt: string;
    overallScore: number;
    executiveSummary: { snapshot: string; verdict: string; topIssues: string[] };
    channels: Array<{
        name: string;
        url?: string;
        score?: number;
        status: "PASS" | "WARNING" | "FAIL" | "UNAVAILABLE";
        screenshotDataUri?: string;
        summary: string;
        findings: Array<{ severity: string; title: string; fix: string }>;
    }>;
}): string {
    const channelCards = audit.channels
        .map((ch) => {
            const body =
                ch.status === "UNAVAILABLE"
                    ? `<p class="muted">Channel data was temporarily unavailable during collection. Re-run this channel to refresh.</p>`
                    : `
              <div class="grid">
                <div>
                  <p>${escapeHtml(ch.summary)}</p>
                  <ul>
                    ${ch.findings
                        .map(
                            (f) =>
                                `<li><strong>[${escapeHtml(f.severity)}] ${escapeHtml(f.title)}:</strong> ${escapeHtml(f.fix)}</li>`
                        )
                        .join("")}
                  </ul>
                </div>
                ${ch.screenshotDataUri
                        ? `<img class="shot" src="${ch.screenshotDataUri}" alt="${escapeHtml(ch.name)} screenshot" />`
                        : ""
                    }
              </div>
            `;
            return `
          <section class="card">
            <div class="card-head">
              <h2>${escapeHtml(ch.name)}</h2>
              <span class="badge">${escapeHtml(ch.status)}${ch.score != null ? ` · ${ch.score}/100` : ""}</span>
            </div>
            ${ch.url ? `<div class="url">${escapeHtml(ch.url)}</div>` : ""}
            ${body}
          </section>
        `;
        })
        .join("");

    return `<!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          @page { size: A4; margin: 16mm; }
          body { font-family: Arial, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.45; }
          h1 { margin: 0 0 4px; font-size: 20px; }
          .meta { color: #475569; margin-bottom: 14px; }
          .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 12px; break-inside: avoid; page-break-inside: avoid; }
          .card-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
          .badge { font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #e2e8f0; }
          .url { color: #334155; font-size: 10px; margin: 4px 0 8px; word-break: break-all; }
          .grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 12px; align-items: start; }
          .shot { width: 100%; max-height: 220px; object-fit: contain; border: 1px solid #e2e8f0; border-radius: 4px; }
          .muted { color: #64748b; font-style: italic; }
          ul { margin: 6px 0 0; padding-left: 16px; }
          li { margin-bottom: 4px; overflow-wrap: anywhere; }
        </style>
      </head>
      <body>
        <h1>Unified Digital Presence Report — ${escapeHtml(audit.businessName)}</h1>
        <div class="meta">Audit ID: ${escapeHtml(audit.id)} · Generated: ${escapeHtml(audit.generatedAt)} · Overall Score: ${audit.overallScore}/100</div>
        <section class="card">
          <h2>1. Executive Summary</h2>
          <p>${escapeHtml(audit.executiveSummary.snapshot)}</p>
          <ol>${audit.executiveSummary.topIssues.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ol>
          <p><strong>Verdict:</strong> ${escapeHtml(audit.executiveSummary.verdict)}</p>
        </section>
        ${channelCards}
      </body>
    </html>`;
}
