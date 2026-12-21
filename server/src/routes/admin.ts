import { Router } from "express";
import argon2 from "argon2";
import { z } from "zod";
import { prisma } from "../config/db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import nodemailer from "nodemailer";
import { logActivity } from "../lib/activity.js";
import { loadSettings, loadSmtpPassword, saveSettings, settingsUpdateSchema } from "../lib/settings.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("ADMIN"));

adminRouter.get("/users", async (_req, res) => {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      lastLoginAt: true,
      lastActiveAt: true,
      _count: { select: { audits: true } },
    },
  });
  res.json({ users });
});

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().optional(),
  role: z.enum(["ADMIN", "MEMBER", "VIEWER"]).default("MEMBER"),
  password: z.string().min(8),
});

adminRouter.post("/users", async (req, res) => {
  const parsed = inviteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid user data" });
    return;
  }
  const { email, name, role, password } = parsed.data;
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  const user = await prisma.user.upsert({
    where: { email },
    update: { name, role, isActive: true, passwordHash },
    create: { email, name, role, isActive: true, passwordHash },
    select: { id: true, email: true, name: true, role: true, isActive: true },
  });

  await logActivity({
    userId: req.user!.id,
    action: "USER_INVITED",
    resourceType: "User",
    resourceId: user.id,
    metadata: { email, role },
  });

  res.status(201).json({ user });
});

adminRouter.patch("/users/:id", async (req, res) => {
  if (req.params.id === req.user!.id) {
    res.status(400).json({ error: "Cannot modify your own admin account" });
    return;
  }
  const schema = z.object({
    role: z.enum(["ADMIN", "MEMBER", "VIEWER"]).optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid update payload" });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: req.params.id },
    data: parsed.data,
    select: { id: true, email: true, role: true, isActive: true },
  });

  await logActivity({
    userId: req.user!.id,
    action: parsed.data.isActive === false ? "USER_DEACTIVATED" : "USER_UPDATED",
    resourceType: "User",
    resourceId: updated.id,
    metadata: parsed.data,
  });

  res.json(updated);
});

adminRouter.get("/activity", async (_req, res) => {
  const logs = await prisma.activityLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { user: { select: { email: true, name: true } } },
  });
  res.json({ logs });
});

adminRouter.get("/activity/export", async (_req, res) => {
  const logs = await prisma.activityLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 2000,
    include: { user: { select: { email: true } } },
  });
  const header = "timestamp,user_email,action,resource_type,resource_id,ip";
  const rows = logs.map((l) =>
    [l.createdAt.toISOString(), l.user?.email || "anonymous", l.action, l.resourceType || "", l.resourceId || "", l.ip || ""]
      .map((c) => `"${String(c).replace(/"/g, '""')}"`)
      .join(",")
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="visionaudit-activity.csv"');
  res.send([header, ...rows].join("\n"));
});

adminRouter.get("/usage", async (_req, res) => {
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86400_000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400_000);

  const users = await prisma.user.findMany({
    include: {
      audits: {
        where: { createdAt: { gte: thirtyDaysAgo } },
        select: { status: true, estimatedCostUsd: true, createdAt: true },
      },
    },
  });

  const members = users.map((u) => {
    const auditsWeek = u.audits.filter((a) => a.createdAt >= sevenDaysAgo).length;
    const succeeded = u.audits.filter((a) => a.status === "DONE").length;
    const failed = u.audits.filter((a) => a.status === "FAILED").length;
    const costUsd = u.audits.reduce((s, a) => s + a.estimatedCostUsd, 0);
    const inactiveDays = u.lastActiveAt
      ? Math.floor((now.getTime() - u.lastActiveAt.getTime()) / 86400_000)
      : null;

    return {
      id: u.id,
      email: u.email,
      role: u.role,
      isActive: u.isActive,
      auditsWeek,
      auditsMonth: u.audits.length,
      succeeded,
      failed,
      estimatedCostUsd: Number(costUsd.toFixed(4)),
      inactiveDays,
    };
  });

  res.json({ members });
});


// ---------------------------------------------------------------------------
// Organisation settings (white-label, report defaults, SMTP)
// ---------------------------------------------------------------------------

function settingsDbError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/AppSettings|does not exist|P2021/i.test(msg)) {
    return "Settings table is missing. Run `npm run db:migrate` (or `npx prisma migrate deploy`) in the server folder, then retry.";
  }
  return "Could not access settings: " + msg.slice(0, 200);
}

adminRouter.get("/settings", async (_req, res) => {
  try {
    res.json(await loadSettings());
  } catch (err) {
    res.status(500).json({ error: settingsDbError(err) });
  }
});

adminRouter.put("/settings", async (req, res) => {
  const parsed = settingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues.map((i) => `${i.path.join(".") || "settings"}: ${i.message}`).join("; "),
    });
    return;
  }
  try {
    const saved = await saveSettings(parsed.data, req.user!.id);
    await logActivity({
      userId: req.user!.id,
      action: "SETTINGS_UPDATED",
      resourceType: "AppSettings",
      resourceId: "default",
      metadata: { companyName: saved.settings.companyName },
    });
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: settingsDbError(err) });
  }
});

adminRouter.post("/settings/test-smtp", async (req, res) => {
  const body = z.object({ to: z.string().trim().email().optional() }).safeParse(req.body ?? {});
  if (!body.success) {
    res.status(400).json({ ok: false, message: "Recipient must be a valid email address." });
    return;
  }
  let settings: Awaited<ReturnType<typeof loadSettings>>["settings"];
  try {
    settings = (await loadSettings()).settings;
  } catch (err) {
    res.json({ ok: false, message: settingsDbError(err) });
    return;
  }
  if (!settings.smtpHost) {
    res.json({ ok: false, message: "SMTP host is not configured. Save your SMTP settings first." });
    return;
  }
  const password = await loadSmtpPassword().catch(() => null);
  const transporter = nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpSecure,
    auth: settings.smtpUser ? { user: settings.smtpUser, pass: password ?? "" } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  const to = body.data.to ?? settings.supportEmail ?? req.user!.email;
  const fromEmail = settings.smtpFromEmail || settings.smtpUser || settings.supportEmail;
  try {
    await transporter.verify();
    if (to && fromEmail) {
      await transporter.sendMail({
        from: settings.smtpFromName ? `"${settings.smtpFromName.replace(/"/g, "")}" <${fromEmail}>` : fromEmail,
        to,
        subject: `${settings.companyName}: SMTP test`,
        text: "Your SMTP settings are working.",
      });
      res.json({ ok: true, message: `SMTP connection verified and a test email was sent to ${to}.` });
    } else {
      res.json({ ok: true, message: "SMTP connection verified (set a From email to send a test message)." });
    }
  } catch (err) {
    res.json({ ok: false, message: `SMTP test failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400) });
  } finally {
    transporter.close();
  }
});
