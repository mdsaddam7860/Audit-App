// Types + guards for the Unified 4-Channel Digital Presence & Website Audit report
// (stored by the Express worker in Audit.resultJson).

export type StatusLabel = "Pass" | "Warning" | "Fail";
export type Severity = "Critical" | "High" | "Medium" | "Low";

export interface UnifiedChannelAudit {
  channel_name: string;
  title_or_handle: string;
  followers_or_reviews: string;
  status: StatusLabel;
  headline_or_bio: string;
  findings: string[];
  recommendations: string[];
  screenshot_url?: string | null;
}

export interface UnifiedSubSection {
  title: string;
  status: StatusLabel;
  findings: string[];
  recommendations: string[];
}

export interface UnifiedReport {
  engine?: string;
  report_title: string;
  business_name: string;
  timestamp: string;
  executive_summary: {
    health_snapshot: string;
    top_5_issues: string[];
    bottom_line_verdict: string;
  };
  scope_and_methodology: string;
  channel_findings: Record<string, UnifiedChannelAudit>;
  consistency_table: Array<{
    metric: string;
    gmb: string;
    instagram: string;
    facebook: string;
    website: string;
  }>;
  website_deep_dive: Partial<
    Record<
      "technical_seo" | "on_page_seo" | "off_page_seo" | "ux_conversion" | "security_maintenance",
      UnifiedSubSection
    >
  >;
  enquiry_leakage: {
    subtitle: string;
    funnel_stages: string[];
    caption: string;
    cards: Array<{ problem: string; impact: string; recommendation: string; result: string }>;
  };
  funnel_consistency: {
    social_links_land_on_live_site: string;
    phone_number_match: string;
    offer_messaging_consistency: string;
    conversion_pathway_alignment: string;
  };
  priority_issues: Array<{
    channel: string;
    severity: Severity;
    issue_description: string;
    business_impact: string;
    action_item: string;
  }>;
  scorecard: {
    gmb_score: number;
    instagram_score: number;
    facebook_score: number;
    website_score: number;
    overall_presence_score: number;
  };
  roadmap: {
    this_week: string[];
    two_weeks: string[];
    thirty_days: string[];
    ongoing: string[];
  };
  closing_note: string;
  screenshot_web_urls?: Record<string, string>;
  pdf_filename?: string;
  skipped_channels?: string[];
}

export function isUnifiedReport(value: unknown): value is UnifiedReport {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.executive_summary === "object" &&
    v.executive_summary !== null &&
    typeof v.scorecard === "object" &&
    v.scorecard !== null &&
    typeof v.channel_findings === "object" &&
    v.channel_findings !== null
  );
}

export const CHANNEL_ORDER = ["gmb", "instagram", "facebook", "website"] as const;

export function asList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string" && x.trim() !== "") : [];
}

export function formatScore(n: unknown): string {
  const num = typeof n === "number" ? n : Number(n);
  return Number.isFinite(num) ? (Math.round(num * 10) / 10).toString() : "–";
}
