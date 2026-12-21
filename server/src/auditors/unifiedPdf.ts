import { chromium } from "playwright-core";
import { resolveChromiumPath } from "../lib/chromiumPath.js";
import type { Branding } from "../lib/settings.js";
import type { UnifiedAuditReportJson } from "./unifiedEngineClient.js";
import { renderUnifiedReportHtml } from "./unifiedReportTemplate.js";

const esc = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Renders the 10-section unified report to a branded A4 PDF (no sidecar needed). */
export async function generateUnifiedPdfBuffer(params: {
  report: UnifiedAuditReportJson;
  branding: Branding;
  screenshots: Record<string, string>;
  overallScore100?: number;
  auditId: string;
}): Promise<Buffer> {
  const executablePath = resolveChromiumPath();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(renderUnifiedReportHtml(params), { waitUntil: "load", timeout: 45000 });
    await page.emulateMedia({ media: "print" });
    const style = "font-size:8px;width:100%;padding:0 12mm;color:#64748b;font-family:Arial,sans-serif;";
    const bytes = await page.pdf({
      format: "A4",
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: `<div style="${style}display:flex;justify-content:space-between;"><span>${esc(params.branding.companyName)}</span><span>Audit ${esc(params.auditId)}</span></div>`,
      footerTemplate: `<div style="${style}display:flex;justify-content:space-between;"><span>${esc(params.branding.footerText)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
      margin: { top: "14mm", bottom: "14mm", left: "0", right: "0" },
    });
    return Buffer.from(bytes);
  } finally {
    await browser.close();
  }
}
