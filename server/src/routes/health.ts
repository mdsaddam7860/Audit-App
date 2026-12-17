import { Router } from "express";
import { prisma } from "../config/db.js";
import { redis } from "../config/redis.js";

export const healthRouter = Router();

const withTimeout = <T>(p: Promise<T>, ms = 3000): Promise<T> =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

healthRouter.get("/", async (_req, res) => {
  let db = false;
  let redisOk = false;

  try {
    await withTimeout(prisma.$queryRaw`SELECT 1`);
    db = true;
  } catch {
    db = false;
  }

  try {
    redisOk = (await withTimeout(redis.ping())) === "PONG";
  } catch {
    redisOk = false;
  }

  const healthy = db && redisOk;
  res.status(healthy ? 200 : 503).json({
    status: healthy ? "ok" : "degraded",
    checks: { db, redis: redisOk },
    timestamp: new Date().toISOString(),
  });
});
