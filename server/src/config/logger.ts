import winston from "winston";
import { env } from "./env.js";

const istTimestamp = winston.format((info) => {
  info.timestamp = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  return info;
});

export const logger = winston.createLogger({
  level: env.LOG_LEVEL,
  format: winston.format.combine(istTimestamp(), winston.format.json()),
  defaultMeta: { service: "visionaudit-server" },
  transports: [new winston.transports.Console()],
});
