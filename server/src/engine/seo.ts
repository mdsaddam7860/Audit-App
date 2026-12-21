/**
 * seo.ts — live technical + on-page SEO crawl (port of seo_analyzer.py).
 * Uses fetch + cheerio. Every request (and redirect hop) passes the SSRF guard.
 */
import * as cheerio from "cheerio";
import { validateSafeUrl } from "../lib/ssrf.js";
import { logger } from "../config/logger.js";

export interface WebsiteSeoData {
  url: string;
  technical: {
    is_https: boolean;
    status_code: number;
    response_time_ms: number;
    has_viewport: boolean;
    canonical_url: string | null;
    has_robots_txt: boolean;
    has_sitemap: boolean;
    schema_types: string[];
  };
  on_page: {
    title_text: string;
    title_length: number;
    meta_description: string;
    description_length: number;
    h1_count: number;
    h1_texts: string[];
    h2_count: number;
    h3_count: number;
    total_images: number;
    images_missing_alt: number;
    og_title: string | null;
    og_image: string | null;
  };
  nap: {
    domain: string;
    found_phones: string[];
    found_emails: string[];
    found_addresses: string[];
    social_links: Record<string, string>;
  };
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

async function safeFetch(
  url: string,
  method: "GET" | "HEAD",
  timeoutMs: number,
  signal?: AbortSignal
): Promise<Response> {
  let current = await validateSafeUrl(url);
  const timeout = AbortSignal.timeout(timeoutMs);
  const sig = signal ? AbortSignal.any([signal, timeout]) : timeout;
  for (let hop = 0; hop < 6; hop++) {
    const res = await fetch(current, { method, headers: { "User-Agent": UA }, redirect: "manual", signal: sig });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      const next = new URL(res.headers.get("location")!, current).toString();
      await res.body?.cancel().catch(() => undefined);
      current = await validateSafeUrl(next);
      continue;
    }
    // expose the final URL (Response.url is empty for manual redirects)
    Object.defineProperty(res, "finalUrl", { value: current });
    return res;
  }
  throw new Error("Too many redirects");
}

const finalUrlOf = (res: Response): string => (res as Response & { finalUrl?: string }).finalUrl ?? res.url;

const uniq = <T>(a: T[]): T[] => [...new Set(a)];

export async function analyzeWebsiteSeo(rawUrl: string, signal?: AbortSignal, timeoutMs = 15_000): Promise<WebsiteSeoData> {
  let target = rawUrl.trim();
  if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
  const parsed = new URL(target);
  const domain = parsed.host;

  const data: WebsiteSeoData = {
    url: target,
    technical: {
      is_https: target.startsWith("https://"),
      status_code: 0,
      response_time_ms: 0,
      has_viewport: false,
      canonical_url: null,
      has_robots_txt: false,
      has_sitemap: false,
      schema_types: [],
    },
    on_page: {
      title_text: "N/A",
      title_length: 0,
      meta_description: "N/A",
      description_length: 0,
      h1_count: 0,
      h1_texts: [],
      h2_count: 0,
      h3_count: 0,
      total_images: 0,
      images_missing_alt: 0,
      og_title: null,
      og_image: null,
    },
    nap: { domain, found_phones: [], found_emails: [], found_addresses: [], social_links: {} },
  };

  const started = Date.now();
  try {
    const res = await safeFetch(target, "GET", timeoutMs, signal);
    data.technical.response_time_ms = Date.now() - started;
    data.technical.status_code = res.status;
    data.technical.is_https = finalUrlOf(res).startsWith("https://");

    if (res.status === 200) {
      const html = await res.text();
      const $ = cheerio.load(html);

      data.technical.has_viewport = $("meta").toArray().some((el) => /viewport/i.test($(el).attr("name") ?? ""));
      const canonical = $("link").toArray().find((el) => /canonical/i.test($(el).attr("rel") ?? ""));
      if (canonical && $(canonical).attr("href")) data.technical.canonical_url = $(canonical).attr("href")!;

      const types: string[] = [];
      $('script[type="application/ld+json"]').each((_, el) => {
        const txt = $(el).text() || "";
        for (const m of txt.matchAll(/"@type"\s*:\s*"([^"]+)"/g)) types.push(m[1]!);
      });
      data.technical.schema_types = uniq(types);

      const title = $("title").first().text().trim();
      if (title) {
        data.on_page.title_text = title;
        data.on_page.title_length = title.length;
      }
      const metaDesc = $("meta").toArray().find((el) => /description/i.test($(el).attr("name") ?? ""));
      const descContent = metaDesc ? ($(metaDesc).attr("content") ?? "").trim() : "";
      if (descContent) {
        data.on_page.meta_description = descContent;
        data.on_page.description_length = descContent.length;
      }

      const h1s = $("h1").toArray();
      data.on_page.h1_count = h1s.length;
      data.on_page.h1_texts = h1s.map((h) => $(h).text().trim()).filter(Boolean).slice(0, 5);
      data.on_page.h2_count = $("h2").length;
      data.on_page.h3_count = $("h3").length;

      const imgs = $("img").toArray();
      data.on_page.total_images = imgs.length;
      data.on_page.images_missing_alt = imgs.filter((i) => !($(i).attr("alt") ?? "").trim()).length;

      data.on_page.og_title = $('meta[property="og:title"]').attr("content") || null;
      data.on_page.og_image = $('meta[property="og:image"]').attr("content") || null;

      const bodyText = $.root().text();
      // Original 3-3-4 pattern from the Python engine, plus Indian mobile formats (+91 98765 43210 / 098765-43210).
      const phones = [
        ...(bodyText.match(/(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g) ?? []),
        ...(bodyText.match(/(?:\+?91[-.\s]?|0)?[6-9]\d{4}[-.\s]?\d{5}/g) ?? []),
      ];
      data.nap.found_phones = uniq(phones.map((p) => p.trim()).filter((p) => p.replace(/\D/g, "").length >= 10)).slice(0, 5);
      const emails = bodyText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [];
      data.nap.found_emails = uniq(
        emails.map((e) => e.toLowerCase().trim()).filter((e) => !e.endsWith(".png") && !e.endsWith(".jpg"))
      ).slice(0, 5);

      $("a[href]").each((_, a) => {
        const href = $(a).attr("href") ?? "";
        const low = href.toLowerCase();
        if (low.includes("instagram.com")) data.nap.social_links.instagram = href;
        else if (low.includes("facebook.com")) data.nap.social_links.facebook = href;
        else if (low.includes("linkedin.com")) data.nap.social_links.linkedin = href;
        else if (low.includes("youtube.com")) data.nap.social_links.youtube = href;
      });
    }
  } catch (err) {
    logger.warn("Live website crawl warning", { target, err: String(err) });
  }

  const probe = async (path: string): Promise<boolean> => {
    try {
      const r = await safeFetch(`${parsed.protocol}//${domain}${path}`, "HEAD", 5_000, signal);
      await r.body?.cancel().catch(() => undefined);
      return r.status === 200 || r.status === 301 || r.status === 302;
    } catch {
      return false;
    }
  };
  [data.technical.has_robots_txt, data.technical.has_sitemap] = await Promise.all([
    probe("/robots.txt"),
    probe("/sitemap.xml"),
  ]);

  return data;
}
