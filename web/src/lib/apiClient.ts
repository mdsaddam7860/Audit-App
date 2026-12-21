"use client";

export interface ApiRequestOptions extends RequestInit {
  csrfToken?: string;
}

const RAW_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:4000/api"
).replace(/\/+$/, "");
const API_BASE = RAW_BASE.endsWith("/api") ? RAW_BASE : `${RAW_BASE}/api`;

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
let cachedCsrfToken: string | null = null;
let csrfPromise: Promise<string | undefined> | null = null;

async function getCsrfToken(forceRefresh = false): Promise<string | undefined> {
  if (!forceRefresh && cachedCsrfToken) return cachedCsrfToken;

  if (!forceRefresh && typeof document !== "undefined") {
    const cookieToken = readCookie("va_csrf");
    if (cookieToken) {
      cachedCsrfToken = cookieToken;
      return cookieToken;
    }
  }

  if (!csrfPromise) {
    csrfPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/csrf`, { credentials: "include" });
        if (!res.ok) return undefined;
        const data = (await res.json().catch(() => ({}))) as { csrfToken?: string };
        const token = data.csrfToken || (typeof document !== "undefined" ? readCookie("va_csrf") : undefined);
        if (token) cachedCsrfToken = token;
        return token;
      } catch {
        return undefined;
      } finally {
        csrfPromise = null;
      }
    })();
  }

  return csrfPromise;
}

function readCookie(name: string): string | undefined {
  if (typeof document === "undefined" || !document.cookie) return undefined;
  for (const part of document.cookie.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${API_BASE}${normalizedPath}`;
  const method = (options.method ?? "GET").toUpperCase();
  const { csrfToken: explicitCsrfToken, ...fetchOptions } = options;

  const buildHeaders = (token?: string) => {
    const headers = new Headers(fetchOptions.headers ?? {});
    if (!headers.has("Content-Type") && fetchOptions.body && !(fetchOptions.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    if (token && !headers.has("x-csrf-token")) {
      headers.set("x-csrf-token", token);
    }
    return headers;
  };

  let csrfToken = explicitCsrfToken;
  if (!csrfToken && MUTATING_METHODS.has(method)) {
    csrfToken = await getCsrfToken(false);
  }

  let res = await fetch(url, {
    ...fetchOptions,
    method,
    headers: buildHeaders(csrfToken),
    credentials: "include",
  });

  // If the cached token was stale/rotated on cross-origin calls, refresh once and retry
  if (res.status === 403 && MUTATING_METHODS.has(method) && !explicitCsrfToken) {
    cachedCsrfToken = null;
    const refreshedToken = await getCsrfToken(true);
    if (refreshedToken) {
      res = await fetch(url, {
        ...fetchOptions,
        method,
        headers: buildHeaders(refreshedToken),
        credentials: "include",
      });
    }
  }

  if (res.status === 428) {
    const body = (await res.json().catch(() => ({}))) as { redirectTo?: string };
    if (typeof window !== "undefined" && window.location.pathname !== "/change-password") {
      window.location.href = body.redirectTo ?? "/change-password";
    }
  }

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new Error(errBody.error || errBody.message || `Request failed (${res.status})`);
  }

  return (await res.json()) as T;
}
