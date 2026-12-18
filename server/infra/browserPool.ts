import { chromium, type Browser, type BrowserContext } from "playwright-core";

export interface BrowserPoolOptions {
  maxConcurrency?: number;
  defaultTimeoutMs?: number;
}

export class BrowserPool {
  private browser: Browser | null = null;
  private launching: Promise<Browser> | null = null;
  private active = 0;
  private readonly queue: Array<() => void> = [];
  private readonly maxConcurrency: number;
  private readonly defaultTimeoutMs: number;

  constructor(options?: BrowserPoolOptions) {
    this.maxConcurrency = Math.max(1, options?.maxConcurrency ?? Number(process.env.PLAYWRIGHT_CONCURRENCY ?? 2));
    this.defaultTimeoutMs = options?.defaultTimeoutMs ?? 30_000;
  }

  private async ensureBrowser(): Promise<Browser> {
    if (this.browser && this.browser.isConnected()) return this.browser;
    if (this.launching) return this.launching;

    const executablePath =
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
      process.env.CHROMIUM_PATH ||
      undefined;

    this.launching = chromium
      .launch({
        headless: true,
        ...(executablePath ? { executablePath } : {}),
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-dev-shm-usage",
          "--disable-gpu",
        ],
      })
      .then((b) => {
        b.on("disconnected", () => {
          this.browser = null;
        });
        this.browser = b;
        return b;
      })
      .finally(() => {
        this.launching = null;
      });

    return this.launching;
  }

  private async acquire(): Promise<void> {
    if (this.active < this.maxConcurrency) {
      this.active += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.queue.push(() => {
        this.active += 1;
        resolve();
      });
    });
  }

  private release(): void {
    this.active = Math.max(0, this.active - 1);
    const next = this.queue.shift();
    if (next) next();
  }

  async withContext<T>(fn: (context: BrowserContext) => Promise<T>): Promise<T> {
    await this.acquire();
    let context: BrowserContext | null = null;
    try {
      const browser = await this.ensureBrowser();
      context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        ignoreHTTPSErrors: false,
      });
      context.setDefaultTimeout(this.defaultTimeoutMs);
      return await fn(context);
    } finally {
      if (context) {
        await context.close().catch(() => {});
      }
      this.release();
    }
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close().catch(() => {});
      this.browser = null;
    }
  }
}

export const browserPool = new BrowserPool();
