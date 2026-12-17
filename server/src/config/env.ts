import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().default("8h"),
  ALLOWED_EMAIL_DOMAIN: z.string().optional().default(""),
  GEMINI_API_KEY: z.string().min(10),
  GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
  GEMINI_MAX_RETRIES: z.coerce.number().int().min(1).default(3),
  GEMINI_INPUT_COST_PER_1M_USD: z.coerce.number().default(0.15),
  GEMINI_OUTPUT_COST_PER_1M_USD: z.coerce.number().default(0.6),
  S3_ENDPOINT: z.string().optional().default("http://localhost:9000"),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().default("visionaudit-private"),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z.string().default("true"),
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_AUDITS_PER_HOUR_USER: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_REQUESTS_PER_MIN_IP: z.coerce.number().int().positive().default(60),
  DAILY_COST_CAP_USD: z.coerce.number().positive().default(25),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(2),
  AUDIT_TIMEOUT_MS: z.coerce.number().int().positive().default(300000),
  LOG_LEVEL: z.string().default("info"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid server environment variables:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
