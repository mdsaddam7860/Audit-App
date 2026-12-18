import fs from "node:fs/promises";
import path from "node:path";
import type { Storage, StorageObject, StoragePutOptions } from "./types.js";

function inferContentTypeFromKey(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".pdf")) return "application/pdf";
  return "application/octet-stream";
}

export class LocalStorage implements Storage {
  private readonly rootDir: string;

  constructor(rootDir = path.resolve(process.cwd(), "storage")) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(key: string): string {
    const normalized = key.replace(/^\/+/, "").replace(/\\/g, "/");
    const target = path.resolve(this.rootDir, normalized);
    if (!target.startsWith(this.rootDir + path.sep) && target !== this.rootDir) {
      throw new Error("Invalid storage key path traversal blocked");
    }
    return target;
  }

  async put(key: string, body: Buffer, _options: StoragePutOptions): Promise<string> {
    const normalized = key.replace(/^\/+/, "");
    const target = this.resolveSafePath(normalized);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, body);
    return normalized;
  }

  async get(key: string): Promise<StorageObject> {
    const normalized = key.replace(/^\/+/, "");
    const target = this.resolveSafePath(normalized);
    const buffer = await fs.readFile(target);
    return {
      buffer,
      contentType: inferContentTypeFromKey(normalized),
      size: buffer.length,
    };
  }

  async delete(key: string): Promise<void> {
    const target = this.resolveSafePath(key);
    await fs.rm(target, { force: true });
  }

  async exists(key: string): Promise<boolean> {
    try {
      const target = this.resolveSafePath(key);
      await fs.access(target);
      return true;
    } catch {
      return false;
    }
  }

  async getDataUri(key: string, maxBytes = 2_500_000): Promise<string | undefined> {
    try {
      const obj = await this.get(key);
      if (obj.size === 0 || obj.size > maxBytes) return undefined;
      return `data:${obj.contentType};base64,${obj.buffer.toString("base64")}`;
    } catch {
      return undefined;
    }
  }
}
