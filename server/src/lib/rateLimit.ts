import { redis } from "../config/redis.js";
import { prisma } from "../config/db.js";
import { env } from "../config/env.js";

export async function checkAuditRateLimit(userId: string, ip: string): Promise<{ ok: boolean; reason?: string }> {
  const userKey = `rl:audit:user:${userId}`;
  const userCount = await redis.incr(userKey);
  if (userCount === 1) await redis.expire(userKey, 3600);
  if (userCount > env.RATE_LIMIT_AUDITS_PER_HOUR_USER) {
    return { ok: false, reason: `Hourly audit limit (${env.RATE_LIMIT_AUDITS_PER_HOUR_USER}/hr) reached.` };
  }

  const ipKey = `rl:req:ip:${ip}`;
  const ipCount = await redis.incr(ipKey);
  if (ipCount === 1) await redis.expire(ipKey, 60);
  if (ipCount > env.RATE_LIMIT_REQUESTS_PER_MIN_IP) {
    return { ok: false, reason: "Too many requests from your IP. Please slow down." };
  }

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const agg = await prisma.audit.aggregate({
    where: { createdAt: { gte: startOfDay } },
    _sum: { estimatedCostUsd: true },
  });
  if ((agg._sum.estimatedCostUsd ?? 0) >= env.DAILY_COST_CAP_USD) {
    return { ok: false, reason: `Daily AI budget cap ($${env.DAILY_COST_CAP_USD.toFixed(2)}) reached.` };
  }

  return { ok: true };
}
