import assert from "node:assert/strict";
import { renderAgencyReportHtml } from "../auditors/reportTemplateV2.js";

const html = renderAgencyReportHtml({
  auditId: "audit_test_1",
  businessName: "Acme Corp",
  generatedAt: "2026-12-18T17:30:00Z",
  overallScore: 72,
  previousOverallScore: 65,
  confidence: "high",
  channels: [
    {
      channel: "website",
      status: "PASS",
      score: 78,
      summary: "Fast HTTPS website with valid viewport.",
      findings: [
        {
          severity: "MEDIUM",
          title: "Missing Open Graph tags",
          description: "Social shares lack preview cards.",
          recommendation: "Add og:title and og:image tags.",
          effort: "low",
          impact: "medium",
        },
      ],
    },
    {
      channel: "gmb",
      status: "PARTIAL",
      score: 66,
      blockedReason: "login wall",
      summary: "Partial profile captured.",
      findings: [],
    },
  ],
  competitors: [
    { name: "Rival Inc", overallScore: 81, channels: { website: 84 } },
  ],
});

assert.ok(html.includes("Acme Corp"));
assert.ok(html.includes("+7 vs prev"));
assert.ok(html.includes("<svg"));
assert.ok(html.includes("Competitor Benchmark"));
assert.ok(html.includes("login wall"));

process.stdout.write("agencyReport tests passed\n");
