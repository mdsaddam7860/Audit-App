import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Storage, StorageObject, StoragePutOptions } from "./types.js";

export interface S3StorageConfig {
  bucket: string;
  region: string;
  endpoint?: string;
  forcePathStyle?: boolean;
  accessKeyId: string;
  secretAccessKey: string;
  defaultTtlSeconds?: number;
}

function inferContentTypeFromKey(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".pdf")) return "application/pdf";
  return "application/octet-stream";
}

export class S3Storage implements Storage {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly defaultTtlSeconds: number;

  constructor(config: S3StorageConfig) {
    this.bucket = config.bucket;
    this.defaultTtlSeconds = config.defaultTtlSeconds ?? 900;
    this.client = new S3Client({
      region: config.region,
      endpoint: config.endpoint || undefined,
      forcePathStyle: config.forcePathStyle ?? false,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  private normalizeKey(keyOrUrl: string): string {
    const trimmed = keyOrUrl.trim();
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      return trimmed.replace(/^\/+/, "");
    }
    try {
      const parsed = new URL(trimmed);
      let path = parsed.pathname.replace(/^\/+/, "");
      if (this.bucket && path.startsWith(`${this.bucket}/`)) {
        path = path.slice(this.bucket.length + 1);
      }
      return path;
    } catch {
      return trimmed.replace(/^\/+/, "");
    }
  }

  async put(key: string, body: Buffer, options: StoragePutOptions): Promise<string> {
    const normalized = this.normalizeKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: normalized,
        Body: body,
        ContentType: options.contentType,
        ...(options.cacheControl ? { CacheControl: options.cacheControl } : {}),
      })
    );
    return normalized;
  }

  async get(key: string): Promise<StorageObject> {
    const normalized = this.normalizeKey(key);
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: normalized,
      })
    );
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) throw new Error(`Empty object body for key: ${normalized}`);
    const contentType =
      res.ContentType && res.ContentType !== "application/octet-stream"
        ? res.ContentType
        : inferContentTypeFromKey(normalized);
    const buffer = Buffer.from(bytes);
    return { buffer, contentType, size: buffer.length };
  }

  async delete(key: string): Promise<void> {
    const normalized = this.normalizeKey(key);
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: normalized,
      })
    );
  }

  async exists(key: string): Promise<boolean> {
    const normalized = this.normalizeKey(key);
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: normalized,
        })
      );
      return true;
    } catch {
      return false;
    }
  }

  async getDataUri(key: string, maxBytes = 2_500_000): Promise<string | undefined> {
    try {
      const obj = await this.get(key);
      if (obj.size === 0 || obj.size > maxBytes) return undefined;
      const mime = obj.contentType.startsWith("image/")
        ? obj.contentType
        : inferContentTypeFromKey(key);
      return `data:${mime};base64,${obj.buffer.toString("base64")}`;
    } catch {
      return undefined;
    }
  }

  async getSignedDownloadUrl(
    key: string,
    downloadFilename?: string,
    ttlSeconds = this.defaultTtlSeconds
  ): Promise<string> {
    const normalized = this.normalizeKey(key);
    const cmd = new GetObjectCommand({
      Bucket: this.bucket,
      Key: normalized,
      ...(downloadFilename
        ? { ResponseContentDisposition: `attachment; filename="${downloadFilename}"` }
        : {}),
    });
    return getSignedUrl(this.client, cmd, { expiresIn: ttlSeconds });
  }
}
