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
import { startAuditWorker } from "./queue/auditQueue.js";
import { csrfGuard } from "./middleware/csrf.js";
import { phase3Router } from "./routes/phase3.js";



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
app.use("/api", csrfGuard);
app.use("/api/health", healthRouter);
app.use("/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/audits", auditsRouter);
app.use("/api/admin", adminRouter);

// Example mount order in server/src/index.ts
app.use("/api", phase3Router);
app.use("/api/audits", auditsRouter);


const worker = startAuditWorker();

const server = app.listen(env.PORT || 8080, () => {
  logger.info(`VisionAudit Express API listening on http://localhost:${env.PORT}`);
});

async function shutdown() {
  logger.info("Shutting down gracefully...");
  await worker.close();
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
