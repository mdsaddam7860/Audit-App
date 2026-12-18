import { env } from "../../config/env.js";
import { LocalStorage } from "./localStorage.js";
import { S3Storage } from "./s3Storage.js";
import type { Storage } from "./types.js";

export type { Storage, StorageObject, StoragePutOptions } from "./types.js";

let singleton: Storage | null = null;

export function getStorage(): Storage {
  if (singleton) return singleton;

  const driver = (process.env.STORAGE_DRIVER ?? "s3").toLowerCase();
  if (driver === "local") {
    singleton = new LocalStorage(process.env.LOCAL_STORAGE_DIR);
    return singleton;
  }

  singleton = new S3Storage({
    bucket: env.S3_BUCKET,
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT || undefined,
    forcePathStyle: env.S3_FORCE_PATH_STYLE === "true",
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    defaultTtlSeconds: env.SIGNED_URL_TTL_SECONDS,
  });
  return singleton;
}
