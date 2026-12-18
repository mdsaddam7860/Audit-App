import type { Server } from "node:http";
import { logger } from "../config/logger.js";

export interface ShutdownHooks {
  server?: Server;
  closeBrowser?: () => Promise<void>;
  closeQueue?: () => Promise<void>;
  closeRedis?: () => Promise<void>;
  closeDb?: () => Promise<void>;
  timeoutMs?: number;
}

export function registerGracefulShutdown(hooks: ShutdownHooks): void {
  let shuttingDown = false;
  const timeoutMs = hooks.timeoutMs ?? 15_000;

  const handle = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("Graceful shutdown initiated", { signal });

    const forceTimer = setTimeout(() => {
      logger.error("Forced shutdown after timeout", { signal, timeoutMs });
      process.exit(1);
    }, timeoutMs);
    forceTimer.unref();

    try {
      if (hooks.server) {
        await new Promise<void>((resolve) => hooks.server!.close(() => resolve()));
      }
      if (hooks.closeQueue) await hooks.closeQueue();
      if (hooks.closeBrowser) await hooks.closeBrowser();
      if (hooks.closeRedis) await hooks.closeRedis();
      if (hooks.closeDb) await hooks.closeDb();
      logger.info("Graceful shutdown complete", { signal });
      process.exit(0);
    } catch (err) {
      logger.error("Error during graceful shutdown", { signal, err: String(err) });
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => void handle("SIGTERM"));
  process.on("SIGINT", () => void handle("SIGINT"));
}
