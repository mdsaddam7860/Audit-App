import crypto from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../config/db.js";
import { env } from "../config/env.js";

const hexColor = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex colour like #0d9488");
const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Must be an http(s) URL or empty");
const optionalEmail = z
  .string()
  .trim()
  .max(200)
  .refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Must be a valid email or empty");

export const settingsSchema = z.object({
  // Company / white-label
  companyName: z.string().trim().min(1).max(120).default("VisionAudit"),
  tagline: z.string().trim().max(200).default(""),
  website: optionalUrl.default(""),
  supportEmail: optionalEmail.default(""),
  contactPhone: z.string().trim().max(40).default(""),
  address: z.string().trim().max(300).default(""),
  logoUrl: optionalUrl.default(""),
  primaryColor: hexColor.default("#0f172a"),
  accentColor: hexColor.default("#0d9488"),
  footerText: z.string().trim().max(200).default("Confidential Digital Presence Audit"),
  reportDisclaimer: z
    .string()
    .trim()
    .max(600)
    .default("This report is based on publicly visible information captured at the time of the audit."),
  // Operations
  timezone: z.string().trim().max(60).default("Asia/Kolkata"),
  retentionDays: z.coerce.number().int().min(7).max(3650).default(90),
  // SMTP (password handled separately)
  smtpHost: z.string().trim().max(200).default(""),
  smtpPort: z.coerce.number().int().min(1).max(65535).default(587),
  smtpSecure: z.boolean().default(false),
  smtpUser: z.string().trim().max(200).default(""),
  smtpFromName: z.string().trim().max(120).default(""),
  smtpFromEmail: optionalEmail.default(""),
});

export type AppSettingsData = z.infer<typeof settingsSchema>;

export const settingsUpdateSchema = settingsSchema.extend({
  /** Write-only. Omit/undefined = keep existing, "" = clear, otherwise replace. */
  smtpPassword: z.string().max(500).optional(),
});

export function defaultSettings(): AppSettingsData {
  return settingsSchema.parse({});
}

// ---- secret box (AES-256-GCM, key derived from JWT_SECRET) ------------------
function key(): Buffer {
  return crypto.createHash("sha256").update(`visionaudit-settings:${env.JWT_SECRET}`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}

export function decryptSecret(payload: string): string | null {
  try {
    const [iv, tag, enc] = payload.split(".").map((p) => Buffer.from(p, "base64"));
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// ---- persistence -------------------------------------------------------------
export async function loadSettings(): Promise<{ settings: AppSettingsData; smtpPasswordSet: boolean }> {
  const row = await prisma.appSettings.findUnique({ where: { id: "default" } });
  const parsed = settingsSchema.safeParse(row?.data ?? {});
  return {
    settings: parsed.success ? parsed.data : defaultSettings(),
    smtpPasswordSet: Boolean(row?.smtpPasswordEnc),
  };
}

export async function saveSettings(
  input: z.infer<typeof settingsUpdateSchema>,
  userId: string
): Promise<{ settings: AppSettingsData; smtpPasswordSet: boolean }> {
  const { smtpPassword, ...data } = input;
  const existing = await prisma.appSettings.findUnique({ where: { id: "default" } });
  let enc = existing?.smtpPasswordEnc ?? null;
  if (smtpPassword !== undefined) enc = smtpPassword === "" ? null : encryptSecret(smtpPassword);

  await prisma.appSettings.upsert({
    where: { id: "default" },
    create: { id: "default", data: data as Prisma.InputJsonObject, smtpPasswordEnc: enc, updatedBy: userId },
    update: { data: data as Prisma.InputJsonObject, smtpPasswordEnc: enc, updatedBy: userId },
  });
  return { settings: data, smtpPasswordSet: Boolean(enc) };
}

export async function loadSmtpPassword(): Promise<string | null> {
  const row = await prisma.appSettings.findUnique({ where: { id: "default" } });
  return row?.smtpPasswordEnc ? decryptSecret(row.smtpPasswordEnc) : null;
}

export interface Branding {
  companyName: string;
  tagline: string;
  website: string;
  supportEmail: string;
  contactPhone: string;
  address: string;
  logoUrl: string;
  primaryColor: string;
  accentColor: string;
  footerText: string;
  reportDisclaimer: string;
}

/** Never throws: reports must still render if the settings table is unavailable. */
export async function loadBranding(): Promise<Branding> {
  try {
    const { settings } = await loadSettings();
    return settings;
  } catch {
    return defaultSettings();
  }
}
