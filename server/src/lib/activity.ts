import { prisma } from "../config/db.js";

const THROTTLE_MS = 5 * 60 * 1000;

export async function logActivity(params: {
  userId?: string | null;
  action: string;
  resourceType?: string;
  resourceId?: string;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}) {
  try {
    await prisma.activityLog.create({
      data: {
        userId: params.userId ?? null,
        action: params.action,
        resourceType: params.resourceType ?? null,
        resourceId: params.resourceId ?? null,
        ip: params.ip ?? null,
        userAgent: params.userAgent ?? null,
        metadata: params.metadata as object | undefined,
      },
    });
  } catch (err) {
    console.error("[activity] log error:", err);
  }
}

export async function touchLastActive(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { lastActiveAt: true } });
  const now = new Date();
  if (!user?.lastActiveAt || now.getTime() - user.lastActiveAt.getTime() > THROTTLE_MS) {
    await prisma.user.update({ where: { id: userId }, data: { lastActiveAt: now } });
  }
}
