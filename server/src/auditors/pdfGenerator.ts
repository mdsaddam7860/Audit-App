import PDFDocument from "pdfkit";
import type { ChannelAuditResult } from "./geminiAuditor.js";

export interface AuditReportPayload {
  auditId: string;
  overallScore: number;
  executiveSummary: string;
  channels: ChannelAuditResult[];
}

export async function generateAuditPdf(report: AuditReportPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: "A4" });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(22).fillColor("#0f172a").text("VisionAudit — Unified Digital Presence Report");
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor("#475569").text(`Audit ID: ${report.auditId} | Generated: ${new Date().toISOString()}`);
    doc.moveDown(1);

    doc.fontSize(16).fillColor("#0284c7").text(`Overall Score: ${report.overallScore}/100`);
    doc.moveDown(0.4);
    doc.fontSize(11).fillColor("#1e293b").text(report.executiveSummary);
    doc.moveDown(1.2);

    for (const ch of report.channels) {
      doc.fontSize(14).fillColor("#0f172a").text(`${ch.channel.toUpperCase()} — ${ch.target}`);
      if (ch.status === "UNAVAILABLE") {
        doc.fontSize(10).fillColor("#b45309").text(`Channel unavailable: ${ch.errorReason}`);
        doc.moveDown(0.8);
        continue;
      }
      doc.fontSize(11).fillColor("#0284c7").text(`Score: ${ch.score}/100`);
      doc.fontSize(10).fillColor("#334155").text(ch.summary);
      doc.moveDown(0.5);

      for (const f of ch.findings) {
        doc.fontSize(10).fillColor("#0f172a").text(`[${f.severity.toUpperCase()}] ${f.title}`, { continued: false });
        doc.fontSize(9).fillColor("#475569").text(`${f.description} — Fix: ${f.recommendation}`);
        doc.moveDown(0.35);
      }
      doc.moveDown(0.8);
    }

    doc.end();
  });
}
