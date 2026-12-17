import { Router } from "express";
import argon2 from "argon2";
import { z } from "zod";
import { prisma } from "../config/db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { logActivity } from "../lib/activity.js";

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
