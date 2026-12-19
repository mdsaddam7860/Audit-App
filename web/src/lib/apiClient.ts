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
  const headers = new Headers(options.headers ?? {});

  if (!headers.has("Content-Type") && options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  let csrfToken =
    options.csrfToken ?? (MUTATING_METHODS.has(method) ? readCookie("va_csrf") : undefined);

  if (!csrfToken && MUTATING_METHODS.has(method)) {
    try {
      await fetch(`${API_BASE}/auth/csrf`, { credentials: "include" });
      csrfToken = readCookie("va_csrf");
    } catch {
      // let request proceed and surface backend error if any
    }
  }

  if (csrfToken && !headers.has("x-csrf-token")) {
    headers.set("x-csrf-token", csrfToken);
  }

  const res = await fetch(url, {
    ...options,
    method,
    headers,
    credentials: "include",
  });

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
