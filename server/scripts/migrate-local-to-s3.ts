import fs from "node:fs/promises";
import path from "node:path";
import { S3Storage } from "../src/lib/storage/s3Storage.js";
import { env } from "../src/config/env.js";

async function walk(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) results.push(...(await walk(full)));
    else results.push(full);
  }
  return results;
}

function guessMime(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".pdf")) return "application/pdf";
  return "application/octet-stream";
}

async function main() {
  const rootDir = path.resolve(process.cwd(), process.env.LOCAL_STORAGE_DIR ?? "storage");
  const dryRun = process.argv.includes("--dry-run");
  const s3 = new S3Storage({
    bucket: env.S3_BUCKET,
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT || undefined,
    forcePathStyle: env.S3_FORCE_PATH_STYLE === "true",
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  });

  const files = await walk(rootDir);
  let migrated = 0;

  for (const file of files) {
    const key = path.relative(rootDir, file).replace(/\\/g, "/");
    if (dryRun) {
      process.stdout.write(`[DRY-RUN] would upload ${key}\n`);
      migrated += 1;
      continue;
    }
    const body = await fs.readFile(file);
    await s3.put(key, body, { contentType: guessMime(file) });
    migrated += 1;
  }

  process.stdout.write(`Done. ${dryRun ? "Scanned" : "Migrated"} ${migrated} file(s).\n`);
}

main().catch((err) => {
  process.stderr.write(`Migration failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
