import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { healthRouter } from "./routes/health.js";
import { authRouter } from "./routes/auth.js";
import { auditsRouter } from "./routes/audits.js";
import { adminRouter } from "./routes/admin.js";
import { startAuditScheduler, startAuditWorker } from "./queue/auditQueue.js";
import { csrfGuard } from "./middleware/csrf.js";
import { phase3Router } from "./routes/phase3.js";
import { createAuditEventsRouter } from "./routes/auditEventsRoute.js";


const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);
const allowedOrigins = new Set(
  [env.FRONTEND_URL, "https://audit-app-eight-theta.vercel.app", "http://localhost:3000"]
    .filter(Boolean)
    .map((u) => u!.trim().replace(/\/+$/, ""))
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin.trim().replace(/\/+$/, ""))) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());
// CSRF applies to every mutating /api request (login/accept-invite are exempt inside the guard).
app.use("/api", csrfGuard);
app.use("/api/health", healthRouter);
app.use("/health", healthRouter);
app.use("/api/auth", authRouter);

// ---------------------------------------------------------------------------
// Route mount order matters:
//   1. phase3Router first. It serves the PUBLIC GET /api/share/:token before
//      its own `requireAuth`, and defines GET /api/audits/compare, which must be
//      registered before auditsRouter's GET /api/audits/:id or "compare" would be
//      captured as an :id.
//   2. The SSE events router (needs req.user, set by phase3's requireAuth).
//   3. auditsRouter, then adminRouter (both enforce their own auth).
// ---------------------------------------------------------------------------
app.use("/api", phase3Router);
app.use("/api", createAuditEventsRouter());
app.use("/api/audits", auditsRouter);
app.use("/api/admin", adminRouter);

const worker = startAuditWorker();

// Due-schedule runner is opt-in so only one designated instance enqueues scheduled audits.
const scheduler = env.ENABLE_AUDIT_SCHEDULER === "true" ? startAuditScheduler() : null;

const server = app.listen(env.PORT || 8080, () => {
  logger.info(`VisionAudit Express API listening on http://localhost:${env.PORT}`);
});

async function shutdown() {
  logger.info("Shutting down gracefully...");
  scheduler?.stop();
  await worker.close();
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
