import crypto from "node:crypto";

export interface GeneratedToken {
  rawToken: string;
  tokenHash: string;
  prefix: string;
}

export function generateOpaqueToken(prefix = "va_"): GeneratedToken {
  const rawToken = `${prefix}${crypto.randomBytes(24).toString("base64url")}`;
  const tokenHash = hashToken(rawToken);
  return { rawToken, tokenHash, prefix: rawToken.slice(0, prefix.length + 6) };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function verifyTokenHash(rawToken: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashToken(rawToken), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function signWebhookPayload(payloadJson: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payloadJson).digest("hex");
}

export function verifyWebhookSignature(
  payloadJson: string,
  secret: string,
  signatureHex: string
): boolean {
  const expected = Buffer.from(signWebhookPayload(payloadJson, secret), "hex");
  const actual = Buffer.from(signatureHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}
