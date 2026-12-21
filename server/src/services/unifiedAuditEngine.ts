import fs from "node:fs/promises";
import path from "node:path";
import * as cheerio from "cheerio";
import { chromium } from "playwright";
import { GoogleGenAI } from "@google/genai";

async function toDataUri(filePath?: string): Promise<string> {
    if (!filePath) return "";
    try {
        const buf = await fs.readFile(filePath);
        return `data:image/png;base64,${buf.toString("base64")}`;
    } catch {
        return "";
    }
}

export async function generateUnifiedPdf(report: UnifiedAuditReport, outputPdfPath: string): Promise<string> {
    await fs.mkdir(path.dirname(outputPdfPath), { recursive: true });

    const shots = {
        gmb: await toDataUri(report.screenshotPaths?.gmb),
        instagram: await toDataUri(report.screenshotPaths?.instagram),
        facebook: await toDataUri(report.screenshotPaths?.facebook),
        website: await toDataUri(report.screenshotPaths?.website),
    };

    const consistencyRows = (report.consistencyTable || [])
        .map(
            (r) =>
                `<tr><td><strong>${r.metric}</strong></td><td>${r.gmb}</td><td>${r.instagram}</td><td>${r.facebook}</td><td>${r.website}</td></tr>`,
        )
        .join("");

    const issuesRows = (report.priorityIssues || [])
        .map(
            (i) =>
                `<tr><td>${i.severity}</td><td>${i.channel}</td><td>${i.issueDescription}</td><td>${i.businessImpact}</td><td>${i.actionItem}</td></tr>`,
        )
        .join("");

    const channelCards = (["gmb", "instagram", "facebook", "website"] as const)
        .map((key) => {
            const ch = report.channelFindings?.[key];
            const img = shots[key] ? `<img src="${shots[key]}" style="width:220px;border:1px solid #cbd5e1;" />` : "";
            return `
        <div style="border:1px solid #cbd5e1;padding:12px;margin-bottom:12px;break-inside:avoid;">
          <h3 style="margin:0 0 6px;">${ch?.channelName || key.toUpperCase()} — ${ch?.status || "N/A"}</h3>
          <p><strong>Handle/Title:</strong> ${ch?.titleOrHandle || "N/A"} | <strong>Proof:</strong> ${ch?.followersOrReviews || "N/A"}</p>
          <div style="display:flex;gap:12px;align-items:flex-start;">
            <div style="flex:1;">
              <p><strong>Findings:</strong> ${(ch?.findings || []).join("; ")}</p>
              <p><strong>Actions:</strong> ${(ch?.recommendations || []).join("; ")}</p>
            </div>
            ${img}
          </div>
        </div>`;
        })
        .join("");

    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:Arial,sans-serif;font-size:12px;color:#0f172a;margin:0}
    h2{border-bottom:2px solid #4f46e5;padding-bottom:4px}
    table{width:100%;border-collapse:collapse;margin:8px 0 16px}
    th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top}
    th{background:#f1f5f9}
  </style></head><body>
    <h1>${report.reportTitle}</h1>
    <p><strong>Business:</strong> ${report.businessName} | <strong>Generated:</strong> ${report.generatedAt}</p>
    <h2>1. Executive Summary</h2>
    <p>${report.executiveSummary?.healthSnapshot || ""}</p>
    <p><strong>Verdict:</strong> ${report.executiveSummary?.bottomLineVerdict || ""}</p>
    <h2>3. Channel Findings</h2>${channelCards}
    <h2>4. Cross-Channel Consistency</h2>
    <table><thead><tr><th>Metric</th><th>GMB</th><th>Instagram</th><th>Facebook</th><th>Website</th></tr></thead><tbody>${consistencyRows}</tbody></table>
    <h2>7. Priority Issues</h2>
    <table><thead><tr><th>Severity</th><th>Channel</th><th>Issue</th><th>Impact</th><th>Action</th></tr></thead><tbody>${issuesRows}</tbody></table>
    <h2>8. Scorecard (0–10)</h2>
    <p>GMB: ${report.scorecard?.gmbScore ?? 0} | IG: ${report.scorecard?.instagramScore ?? 0} | FB: ${report.scorecard?.facebookScore ?? 0} | Web: ${report.scorecard?.websiteScore ?? 0} | Overall: ${report.scorecard?.overallPresenceScore ?? 0}</p>
    <h2>10. Closing Note</h2><p>${report.closingNote || ""}</p>
  </body></html>`;

    const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    try {
        const page = await browser.newPage();
        await page.setContent(html, { waitUntil: "networkidle" });
        await page.pdf({
            path: outputPdfPath,
            format: "A4",
            printBackground: true,
            margin: { top: "12mm", right: "12mm", bottom: "12mm", left: "12mm" },
        });
    } finally {
        await browser.close();
    }
    return outputPdfPath;
}

export interface UnifiedAuditInput {
    auditId: string;
    businessName?: string;
    city?: string;
    website?: string;
    instagram?: string;
    facebook?: string;
    gmb?: string;
    reportsDir?: string;
}

export interface UnifiedAuditReport {
    reportTitle: string;
    businessName: string;
    generatedAt: string;
    executiveSummary: {
        healthSnapshot: string;
        top5Issues: string[];
        bottomLineVerdict: string;
    };
    scopeAndMethodology: string;
    channelFindings: Record<
        string,
        {
            channelName: string;
            titleOrHandle: string;
            followersOrReviews: string;
            status: "Pass" | "Warning" | "Fail";
            headlineOrBio: string;
            findings: string[];
            recommendations: string[];
        }
    >;
    consistencyTable: Array<{
        metric: string;
        gmb: string;
        instagram: string;
        facebook: string;
        website: string;
    }>;
    websiteDeepDive: Record<
        "technicalSeo" | "onPageSeo" | "offPageSeo" | "uxConversion" | "securityMaintenance",
        { title: string; status: "Pass" | "Warning" | "Fail"; findings: string[]; recommendations: string[] }
    >;
    enquiryLeakage: {
        subtitle: string;
        funnelStages: string[];
        cards: Array<{ problem: string; impact: string; recommendation: string; result: string }>;
    };
    funnelConsistency: {
        socialLinksLandOnLiveSite: string;
        phoneNumberMatch: string;
        offerMessagingConsistency: string;
        conversionPathwayAlignment: string;
    };
    priorityIssues: Array<{
        channel: string;
        severity: "Critical" | "High" | "Medium" | "Low";
        issueDescription: string;
        businessImpact: string;
        actionItem: string;
    }>;
    scorecard: {
        gmbScore: number;
        instagramScore: number;
        facebookScore: number;
        websiteScore: number;
        overallPresenceScore: number;
    };
    roadmap: {
        thisWeek: string[];
        twoWeeks: string[];
        thirtyDays: string[];
        ongoing: string[];
    };
    closingNote: string;
    screenshotPaths: Record<string, string>;
}

async function crawlSeo(rawUrl: string) {
    const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const started = Date.now();
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15000) });
    const html = await res.text();
    const $ = cheerio.load(html);
    const parsed = new URL(res.url);

    const phones = [...new Set((html.match(/(?:\+?\d{1,3}[\s-]?)?\(?\d{3}\)?[\s-]?\d{3,5}[\s-]?\d{4}/g) || []))].slice(0, 5);
    const emails = [...new Set((html.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []))].slice(0, 5);
    const h1Texts = $("h1").map((_, el) => $(el).text().trim()).get().filter(Boolean).slice(0, 5);
    const totalImages = $("img").length;
    const imagesMissingAlt = $("img").filter((_, el) => !($(el).attr("alt") || "").trim()).length;

    const checkHead = async (target: string) => {
        try {
            const r = await fetch(target, { method: "HEAD", signal: AbortSignal.timeout(5000) });
            return r.ok || [301, 302].includes(r.status);
        } catch {
            return false;
        }
    };

    return {
        url: res.url,
        statusCode: res.status,
        responseTimeMs: Date.now() - started,
        isHttps: parsed.protocol === "https:",
        hasViewport: Boolean($('meta[name="viewport"]').length),
        canonicalUrl: $('link[rel="canonical"]').attr("href") || null,
        hasRobotsTxt: await checkHead(`${parsed.origin}/robots.txt`),
        hasSitemap: await checkHead(`${parsed.origin}/sitemap.xml`),
        title: $("title").text().trim() || "N/A",
        metaDescription: $('meta[name="description"]').attr("content")?.trim() || "N/A",
        h1Count: $("h1").length,
        h1Texts,
        h2Count: $("h2").length,
        h3Count: $("h3").length,
        totalImages,
        imagesMissingAlt,
        phones,
        emails,
    };
}

function normalizeUrl(target: string, channel: "website" | "instagram" | "facebook" | "gmb", businessName?: string, city?: string) {
    const raw = target.trim();
    if (channel === "instagram") {
        const handle = raw.replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").split(/[/?]/)[0];
        return `https://www.instagram.com/${handle}/`;
    }
    if (channel === "facebook") {
        return /^https?:\/\//i.test(raw) ? raw : `https://www.facebook.com/${raw.replace(/^\/+/, "")}`;
    }
    if (channel === "gmb") {
        if (/^https?:\/\//i.test(raw)) return raw;
        const query = [raw, businessName, city].filter(Boolean).join(" ");
        return `https://www.google.com/maps/search/${encodeURIComponent(query)}`;
    }
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

export async function runUnifiedAuditEngine(input: UnifiedAuditInput): Promise<UnifiedAuditReport> {
    const reportsDir = path.resolve(input.reportsDir || path.join(process.cwd(), "reports", input.auditId));
    await fs.mkdir(reportsDir, { recursive: true });

    const seo = input.website ? await crawlSeo(input.website) : null;
    const screenshotPaths: Record<string, string> = {};
    const imageParts: Array<{ inlineData: { data: string; mimeType: string } }> = [];

    const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
    try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await context.newPage();

        const targets: Array<["website" | "instagram" | "facebook" | "gmb", string | undefined]> = [
            ["website", input.website],
            ["instagram", input.instagram],
            ["facebook", input.facebook],
            ["gmb", input.gmb],
        ];

        for (const [channel, target] of targets) {
            if (!target?.trim()) continue;
            const url = normalizeUrl(target, channel, input.businessName, input.city);
            await page.goto(url, { waitUntil: "domcontentloaded", timeout: 35000 }).catch(() => { });
            await page.waitForTimeout(2000);
            await page.evaluate(() => {
                document.querySelectorAll('div[role="dialog"]').forEach((el) => el.remove());
            });

            const filePath = path.join(reportsDir, `${channel}.png`);
            if (channel === "gmb") {
                const panel = page.locator('div[role="main"], div.m6QE2c').first();
                if (await panel.isVisible().catch(() => false)) {
                    await panel.screenshot({ path: filePath }).catch(async () => page.screenshot({ path: filePath, fullPage: true }));
                } else {
                    await page.screenshot({ path: filePath, fullPage: true });
                }
            } else {
                await page.screenshot({ path: filePath, fullPage: true });
            }

            screenshotPaths[channel] = filePath;
            const buf = await fs.readFile(filePath);
            imageParts.push({ inlineData: { data: buf.toString("base64"), mimeType: "image/png" } });
        }
    } finally {
        await browser.close();
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const prompt = [
        "Produce a strict JSON UnifiedAuditReport matching the 10-section schema.",
        `Business Name: ${input.businessName || seo?.title || "Target Business"}`,
        `City: ${input.city || "N/A"}`,
        `SEO Crawl: ${JSON.stringify(seo)}`,
        `Channels Captured: ${Object.keys(screenshotPaths).join(", ")}`,
    ].join("\n");

    const response = await ai.models.generateContent({
        model: process.env.GEMINI_VISION_MODEL || "gemini-2.5-flash",
        contents: [prompt, ...imageParts],
        config: { responseMimeType: "application/json", temperature: 0.1 },
    });

    const rawText = response.text || "{}";
    const cleaned = rawText.replace(/^```json\s*|\s*```$/g, "").trim();
    const parsed = JSON.parse(cleaned) as UnifiedAuditReport;

    return {
        ...parsed,
        reportTitle: parsed.reportTitle || "Unified Digital Presence & Website Audit Report",
        businessName: input.businessName || parsed.businessName || seo?.title || "Target Business",
        generatedAt: new Date().toISOString(),
        screenshotPaths,
    };
}
