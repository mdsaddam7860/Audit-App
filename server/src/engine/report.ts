/**
 * report.ts — turns Gemini's raw JSON into the stable UnifiedAuditReportJson shape
 * (port of the Pydantic assembly in run_unified_multi_channel_audit, including its
 * fallback defaults). Everything is coerced so a sloppy model reply never crashes the audit.
 */
import type { UnifiedAuditReportJson } from "../auditors/unifiedEngineClient.js";
import type { ChannelMetrics } from "./capture.js";
import type { WebsiteSeoData } from "./seo.js";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : v == null ? d : String(v));
const strOr = (v: unknown, d: string): string => (typeof v === "string" && v.trim() ? v : d);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strArr = (v: unknown): string[] => arr(v).map((x) => str(x)).filter((x) => x.trim());
const num = (v: unknown, d: number): number => {
  const n = typeof v === "number" ? v : Number.parseFloat(str(v));
  return Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : d;
};
const status = (v: unknown): "Pass" | "Warning" | "Fail" => {
  const s = str(v).trim().toLowerCase();
  if (s.startsWith("pass")) return "Pass";
  if (s.startsWith("fail")) return "Fail";
  return "Warning";
};
const severity = (v: unknown): "Critical" | "High" | "Medium" | "Low" => {
  const s = str(v).trim().toLowerCase();
  if (s.startsWith("crit")) return "Critical";
  if (s.startsWith("high")) return "High";
  if (s.startsWith("low")) return "Low";
  return "Medium";
};
const present = (v: string) => !!v && v !== "N/A";

// Example strings from the prompt template. Smaller models sometimes echo them back instead of real data.
const PLACEHOLDERS = new Set(
  [
    "category / address",
    "page intro",
    "bio text",
    "hero headline",
    "title / business name",
    "rating stars & review count",
    "followers count",
    "followers / likes",
    "@handle",
    "page name",
    "website title / domain",
    "string",
  ].map((x) => x.toLowerCase())
);
const cleanField = (v: unknown, d = "N/A"): string => {
  const t = str(v, d).trim();
  return !t || PLACEHOLDERS.has(t.toLowerCase()) ? d : t;
};

function subSection(raw: unknown, title: string) {
  const o = isObj(raw) ? raw : {};
  return {
    title: strOr(o.title, title),
    status: status(o.status),
    findings: strArr(o.findings),
    recommendations: strArr(o.recommendations),
  };
}

const DEFAULT_CARDS = [
  {
    problem: "Website shows leftover template content or generic copy",
    impact: "Prospects making a sensitive service decision lose trust instantly and leave",
    recommendation: "Rebuild website content to be 100% specific to core services & target clients",
    result: "Higher time-on-site and more completed enquiries",
  },
  {
    problem: "No visible Google reviews vs. nearby competitors",
    impact: "Prospects comparing businesses see 0 reviews here vs. 25-30+ elsewhere -> lower trust",
    recommendation: "Claim & optimize Google Business Profile; start a systematic review-collection routine",
    result: "Improved local ranking and more inbound calls",
  },
  {
    problem: "Social media profiles (Instagram/Facebook) lack active clinic/brand identity",
    impact: "Prospects cannot easily find or follow the business; service proof content stays undiscovered",
    recommendation: "Launch a dedicated business Instagram & Facebook presence with service proof",
    result: "Wider local reach among active prospects searching for support",
  },
];

const DEFAULT_ISSUES: UnifiedAuditReportJson["priority_issues"] = [
  {
    channel: "Website SEO",
    severity: "High",
    issue_description: "Missing canonical tags, Schema.org markup, and heading tag hierarchy (H1-H3)",
    business_impact: "Limits Google indexation and local search visibility for core medical/service queries",
    action_item: "Implement JSON-LD Schema markup and structure H1-H3 heading tags across all key landing pages",
  },
  {
    channel: "Google Business Profile",
    severity: "High",
    issue_description: "Inconsistent phone number and limited active review collection routine",
    business_impact: "Reduces local pack map rankings and conversion trust vs. nearby competitors",
    action_item: "Update GMB phone number to primary contact line and launch an automated review invitation campaign",
  },
  {
    channel: "Instagram & Facebook",
    severity: "Medium",
    issue_description: "Low posting frequency and missing clickable website links in bio",
    business_impact: "Prospects visiting social pages see inactive profiles and cannot navigate to book services",
    action_item: "Publish 3x weekly service highlights/patient proof posts and add direct landing page link in bio",
  },
  {
    channel: "Cross-Channel Consistency",
    severity: "Medium",
    issue_description: "NAP (Name, Address, Phone) variations across GMB, Facebook, and Website",
    business_impact: "Confuses local search engine indexing algorithms and potential clients seeking directions/calls",
    action_item: "Audit and synchronize NAP details across all local directories, Facebook Intro, and Website footer",
  },
];

const DEFAULT_CLOSING =
  "This Unified Digital Presence & Website Audit provides a high-impact roadmap to bridge conversion gaps across your website, Google Business Profile, Instagram, and Facebook. By executing the 30-day action plan—standardizing contact information, building social proof, and sharpening website value messaging—your business will eliminate customer enquiry leakage and maximize inbound conversion performance.";

export function buildUnifiedReport(params: {
  data: Obj;
  seo: WebsiteSeoData;
  metrics: Record<string, ChannelMetrics>;
  /** Business name supplied by the user, used when the model gives none. */
  businessNameHint?: string;
}): UnifiedAuditReportJson {
  const { data, seo, metrics } = params;

  const es = isObj(data.executive_summary) ? data.executive_summary : {};

  const channel_findings: UnifiedAuditReportJson["channel_findings"] = {};
  for (const [key, raw] of Object.entries(isObj(data.channel_findings) ? data.channel_findings : {})) {
    const c = isObj(raw) ? raw : {};
    const em = metrics[key];
    const proof = em && present(em.followers_or_reviews) ? em.followers_or_reviews : cleanField(c.followers_or_reviews);
    channel_findings[key] = {
      channel_name: strOr(c.channel_name, key.toUpperCase()),
      title_or_handle: em && present(em.title_or_handle) ? em.title_or_handle : cleanField(c.title_or_handle),
      followers_or_reviews: proof,
      status: status(c.status),
      headline_or_bio: cleanField(c.headline_or_bio),
      findings: strArr(c.findings),
      recommendations: strArr(c.recommendations),
      screenshot_url: null,
    };
  }

  const consistency_table = arr(data.consistency_table)
    .filter(isObj)
    .map((r) => ({
      metric: str(r.metric),
      gmb: cleanField(r.gmb),
      instagram: cleanField(r.instagram),
      facebook: cleanField(r.facebook),
      website: cleanField(r.website),
    }));

  const dd = isObj(data.website_deep_dive) ? data.website_deep_dive : {};

  const el = isObj(data.enquiry_leakage) ? data.enquiry_leakage : {};
  const cards = arr(el.cards)
    .filter(isObj)
    .map((c) => ({
      problem: str(c.problem),
      impact: str(c.impact),
      recommendation: str(c.recommendation),
      result: str(c.result),
    }));
  const funnelStages = strArr(el.funnel_stages);

  const fc = isObj(data.funnel_consistency) ? data.funnel_consistency : {};

  const issues = arr(data.priority_issues)
    .filter(isObj)
    .filter((i) => str(i.issue_description).trim())
    .map((i) => ({
      channel: strOr(i.channel, "Cross-Channel"),
      severity: severity(i.severity),
      issue_description: str(i.issue_description),
      business_impact: str(i.business_impact),
      action_item: str(i.action_item),
    }));

  const sc = isObj(data.scorecard) ? data.scorecard : {};
  const rm = isObj(data.roadmap) ? data.roadmap : {};
  const rmList = (v: unknown, d: string[]) => (strArr(v).length ? strArr(v) : d);

  const closing = str(data.closing_note);
  const closingOk = closing.trim().length >= 30 && !closing.trim().toLowerCase().startsWith("thank you");

  return {
    report_title: strOr(data.report_title, "Unified Digital Presence & Website Audit Report"),
    business_name: strOr(data.business_name, "") || params.businessNameHint || seo.nap.domain || "Digital Presence Client",
    timestamp: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
    executive_summary: {
      health_snapshot: str(es.health_snapshot),
      top_5_issues: strArr(es.top_5_issues),
      bottom_line_verdict: str(es.bottom_line_verdict),
    },
    scope_and_methodology: strOr(
      data.scope_and_methodology,
      "Channels covered: Google Business Profile, Instagram, Facebook, Website."
    ),
    channel_findings,
    consistency_table,
    website_deep_dive: {
      technical_seo: subSection(dd.technical_seo, "5.1 Technical SEO"),
      on_page_seo: subSection(dd.on_page_seo, "5.2 On-Page SEO"),
      off_page_seo: subSection(dd.off_page_seo, "5.3 Off-Page SEO"),
      ux_conversion: subSection(dd.ux_conversion, "5.4 UX & Conversion"),
      security_maintenance: subSection(dd.security_maintenance, "5.5 Security & Maintenance"),
    },
    enquiry_leakage: {
      subtitle: strOr(el.subtitle, "The customer journey is leaking at every missing digital touchpoint"),
      funnel_stages: funnelStages.length
        ? funnelStages
        : [
            "Local Searches",
            "Website / Profile Visits",
            "Enquiry (Call / WhatsApp)",
            "Consultation Booked",
            "Enrolled / Customer Acquired",
          ],
      caption: strOr(
        el.caption,
        "Illustrative funnel — typical drop-off pattern for businesses without consistent brand content or a consolidated Google profile."
      ),
      cards: cards.length ? cards : DEFAULT_CARDS,
    },
    funnel_consistency: {
      social_links_land_on_live_site: strOr(
        fc.social_links_land_on_live_site,
        "Social links across Instagram & Facebook are partially mapped; ensure a direct link to the main service booking page is embedded in all bios."
      ),
      phone_number_match: strOr(
        fc.phone_number_match,
        "Phone numbers vary across GMB, Facebook, and Website. Standardize to a single primary contact number to prevent missed prospect calls."
      ),
      offer_messaging_consistency: strOr(
        fc.offer_messaging_consistency,
        "Brand messaging differs across channels. Align service offerings, emergency care details, and key value propositions."
      ),
      conversion_pathway_alignment: strOr(
        fc.conversion_pathway_alignment,
        "Conversion flow requires single-click WhatsApp/Call CTAs across all mobile profiles to capture immediate local inquiries."
      ),
    },
    priority_issues: issues.length ? issues : DEFAULT_ISSUES,
    scorecard: {
      gmb_score: num(sc.gmb_score, 7),
      instagram_score: num(sc.instagram_score, 7),
      facebook_score: num(sc.facebook_score, 7),
      website_score: num(sc.website_score, 7),
      overall_presence_score: num(sc.overall_presence_score, 7),
    },
    roadmap: {
      this_week: rmList(rm.this_week, [
        "Standardize NAP (Name, Address, Phone) details across Google Business Profile, Website footer, and Facebook.",
        "Add business phone number and main website link directly to GMB profile.",
      ]),
      two_weeks: rmList(rm.two_weeks, [
        "Rebuild website hero headline & CTAs to target core service inquiries.",
        "Launch a review-collection campaign to gather 10+ Google reviews.",
      ]),
      thirty_days: rmList(rm.thirty_days, [
        "Publish 8+ high-value service post graphics on Instagram and Facebook.",
        "Optimize technical SEO page speed and fix heading tag hierarchy (H1-H3).",
      ]),
      ongoing: rmList(rm.ongoing, [
        "Maintain weekly post updates across Instagram & Facebook.",
        "Monitor Google Business Profile reviews and respond within 24 hours.",
      ]),
    },
    closing_note: closingOk ? closing : DEFAULT_CLOSING,
    screenshot_web_urls: {},
  };
}
