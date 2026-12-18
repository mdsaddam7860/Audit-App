export interface WhiteLabelSettings {
  companyName: string;
  logoDataUri?: string;
  primaryColor: string;
  accentColor: string;
  footerText: string;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const DEFAULT_WHITE_LABEL: WhiteLabelSettings = {
  companyName: "VisionAudit",
  primaryColor: "#0f172a",
  accentColor: "#0d9488",
  footerText: "Confidential Digital Presence Audit",
};

export function sanitizeWhiteLabel(
  input?: Partial<WhiteLabelSettings> | null
): WhiteLabelSettings {
  const companyName =
    typeof input?.companyName === "string" && input.companyName.trim()
      ? input.companyName.trim().slice(0, 80)
      : DEFAULT_WHITE_LABEL.companyName;

  const primaryColor =
    typeof input?.primaryColor === "string" && HEX_COLOR_RE.test(input.primaryColor.trim())
      ? input.primaryColor.trim()
      : DEFAULT_WHITE_LABEL.primaryColor;

  const accentColor =
    typeof input?.accentColor === "string" && HEX_COLOR_RE.test(input.accentColor.trim())
      ? input.accentColor.trim()
      : DEFAULT_WHITE_LABEL.accentColor;

  const footerText =
    typeof input?.footerText === "string" && input.footerText.trim()
      ? input.footerText.trim().slice(0, 140)
      : DEFAULT_WHITE_LABEL.footerText;

  const logoDataUri =
    typeof input?.logoDataUri === "string" &&
    input.logoDataUri.startsWith("data:image/")
      ? input.logoDataUri
      : undefined;

  return { companyName, primaryColor, accentColor, footerText, logoDataUri };
}
