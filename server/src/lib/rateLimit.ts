import { redis } from "../config/redis.js";
import { prisma } from "../config/db.js";
import { env } from "../config/env.js";

export interface AuditRateLimitOptions {
  role?: string;
  bypass?: boolean;
  dryRun?: boolean;
}

export async function checkAuditRateLimit(
  userId: string,
  ip: string,
  options?: AuditRateLimitOptions
): Promise<{ ok: boolean; reason?: string; remainingHourly?: number }> {
  const isAdminBypass =
    options?.bypass === true ||
    options?.role === "SUPER_ADMIN" ||
    options?.role === "ADMIN";

  const hourlyLimit = Math.max(1, env.RATE_LIMIT_AUDITS_PER_HOUR_USER);
  const perMinLimit = Math.max(1, env.RATE_LIMIT_REQUESTS_PER_MIN_IP);

  const userKey = `rl:audit:user:${userId}`;
  const ipKey = `rl:req:ip:${ip}`;

  if (options?.dryRun) {
    const currentUser = Number((await redis.get(userKey)) ?? 0);
    return {
      ok: isAdminBypass || currentUser < hourlyLimit,
      remainingHourly: Math.max(0, hourlyLimit - currentUser),
    };
  }

  const ipCount = await redis.incr(ipKey);
  if (ipCount === 1) await redis.expire(ipKey, 60);
  if (!isAdminBypass && ipCount > perMinLimit) {
    return { ok: false, reason: "Too many requests from your IP. Please slow down." };
  }

  const userCount = await redis.incr(userKey);
  if (userCount === 1) await redis.expire(userKey, 3600);
  if (!isAdminBypass && userCount > hourlyLimit) {
    const ttl = await redis.ttl(userKey);
    const retryMinutes = ttl > 0 ? Math.ceil(ttl / 60) : 60;
    return {
      ok: false,
      reason: `Hourly audit limit (${hourlyLimit}/hr) reached. Try again in ~${retryMinutes} min.`,
      remainingHourly: 0,
    };
  }

  if (!isAdminBypass) {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const agg = await prisma.audit.aggregate({
      where: { createdAt: { gte: startOfDay } },
      _sum: { estimatedCostUsd: true },
    });
    if ((agg._sum.estimatedCostUsd ?? 0) >= env.DAILY_COST_CAP_USD) {
      return {
        ok: false,
        reason: `Daily AI budget cap ($${env.DAILY_COST_CAP_USD.toFixed(2)}) reached.`,
      };
    }
  }

  return {
    ok: true,
    remainingHourly: Math.max(0, hourlyLimit - userCount),
  };
}

export async function resetAuditRateLimit(userId: string, ip?: string): Promise<void> {
  await redis.del(`rl:audit:user:${userId}`);
  if (ip) {
    await redis.del(`rl:req:ip:${ip}`);
  }
}
