export interface StoragePutOptions {
  contentType: string;
  cacheControl?: string;
}

export interface StorageObject {
  buffer: Buffer;
  contentType: string;
  size: number;
}

export interface Storage {
  put(key: string, body: Buffer, options: StoragePutOptions): Promise<string>;
  get(key: string): Promise<StorageObject>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  getDataUri(key: string, maxBytes?: number): Promise<string | undefined>;
  getSignedDownloadUrl?(key: string, downloadFilename?: string, ttlSeconds?: number): Promise<string>;
}
