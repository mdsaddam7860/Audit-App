import { chromium } from "playwright-core";
import { getPrivateObjectDataUri } from "../lib/storage.js";
import { renderAuditReportHtml, type AuditReportPayload } from "./reportTemplate.js";

function escapeHeaderText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function hydrateReportScreenshots(report: AuditReportPayload): Promise<AuditReportPayload> {
  const channels = await Promise.all(
    (report.channels ?? []).map(async (ch) => {
      if (ch.screenshotDataUri) return ch;

      const candidate =
        (ch as {
          screenshotDataUri?: string;
          screenshotKey?: string;
          r2Key?: string;
          screenshotUrl?: string;
        }).screenshotKey ??
        (ch as { r2Key?: string }).r2Key ??
        (ch as { screenshotUrl?: string }).screenshotUrl;

      if (!candidate) return ch;
      if (candidate.startsWith("data:image/")) {
        return { ...ch, screenshotDataUri: candidate };
      }

      const dataUri = await getPrivateObjectDataUri(candidate);
      return dataUri ? { ...ch, screenshotDataUri: dataUri } : ch;
    })
  );

  return { ...report, channels };
}

export async function generateAuditPdfBuffer(report: AuditReportPayload): Promise<Buffer> {
  const executablePath =
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
    process.env.CHROMIUM_PATH ||
    undefined;

  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
    ],
  });

  try {
    const page = await browser.newPage();
    const hydratedReport = await hydrateReportScreenshots(report);
    const html = renderAuditReportHtml(hydratedReport);
    const headerId = hydratedReport.auditId ?? hydratedReport.id ?? "report";
    const safeAuditId = escapeHeaderText(headerId);

    await page.setContent(html, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.emulateMedia({ media: "print" });

    const pdfBytes = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: `<div style="font-size:8px;width:100%;padding:0 14mm;color:#64748b;display:flex;justify-content:space-between;"><span>VisionAudit Report</span><span>${safeAuditId}</span></div>`,
      footerTemplate: `<div style="font-size:8px;width:100%;text-align:center;color:#64748b;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>`,
      margin: { top: "18mm", bottom: "18mm", left: "14mm", right: "14mm" },
    });

    return Buffer.from(pdfBytes);
  } finally {
    await browser.close();
  }
}

export async function generateAuditPdf(report: AuditReportPayload): Promise<Buffer> {
  return generateAuditPdfBuffer(report);
}
