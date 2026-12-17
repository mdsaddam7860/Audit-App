import Redis from "ioredis";
import { env } from "./env.js";
import { logger } from "./logger.js";

// family: 0 resolves both IPv4 and IPv6 — Railway private networking (*.railway.internal) is IPv6.
export const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, family: 0 });
redis.on("error", (err) => logger.error(`Redis error: ${err.message}`));
