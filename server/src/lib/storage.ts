import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config/env.js";

const s3 = new S3Client({
  region: env.S3_REGION,
  endpoint: env.S3_ENDPOINT || undefined,
  forcePathStyle: env.S3_FORCE_PATH_STYLE === "true",
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  },
});

function inferContentTypeFromKey(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".pdf")) return "application/pdf";
  return "application/octet-stream";
}

function normalizeObjectKey(keyOrUrl: string): string {
  const trimmed = keyOrUrl.trim();
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    return trimmed.replace(/^\/+/, "");
  }

  try {
    const parsed = new URL(trimmed);
    let path = parsed.pathname.replace(/^\/+/, "");
    if (env.S3_BUCKET && path.startsWith(`${env.S3_BUCKET}/`)) {
      path = path.slice(env.S3_BUCKET.length + 1);
    }
    return path;
  } catch {
    return trimmed.replace(/^\/+/, "");
  }
}

export async function uploadPrivateObject(key: string, body: Buffer, contentType: string): Promise<string> {
  const normalizedKey = normalizeObjectKey(key);
  await s3.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: normalizedKey,
      Body: body,
      ContentType: contentType,
    })
  );
  return normalizedKey;
}

export async function getPrivateObjectBuffer(key: string): Promise<{ buffer: Buffer; contentType: string }> {
  const normalizedKey = normalizeObjectKey(key);
  const res = await s3.send(
    new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: normalizedKey,
    })
  );
  const bytes = await res.Body?.transformToByteArray();
  if (!bytes) throw new Error("Empty object body");

  const contentType =
    res.ContentType && res.ContentType !== "application/octet-stream"
      ? res.ContentType
      : inferContentTypeFromKey(normalizedKey);

  return {
    buffer: Buffer.from(bytes),
    contentType,
  };
}

export async function getPrivateObjectDataUri(key: string, maxBytes = 2_500_000): Promise<string | undefined> {
  try {
    const { buffer, contentType } = await getPrivateObjectBuffer(key);
    if (buffer.length === 0 || buffer.length > maxBytes) return undefined;
    const mime = contentType.startsWith("image/") ? contentType : inferContentTypeFromKey(key);
    return `data:${mime};base64,${buffer.toString("base64")}`;
  } catch {
    return undefined;
  }
}

export async function getPrivateSignedUrl(key: string, downloadFilename?: string): Promise<string> {
  const normalizedKey = normalizeObjectKey(key);
  const cmd = new GetObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: normalizedKey,
    ...(downloadFilename
      ? { ResponseContentDisposition: `attachment; filename="${downloadFilename}"` }
      : {}),
  });
  return getSignedUrl(s3, cmd, { expiresIn: env.SIGNED_URL_TTL_SECONDS });
}
