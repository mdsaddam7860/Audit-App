import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";


export const CSRF_COOKIE_NAME = "va_csrf";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const EXEMPT_PATHS = new Set(["/auth/login", "/auth/accept-invite"]);

function parseCookies(req: Request): Record<string, string> {
    const header = req.headers.cookie;
    if (!header) return {};
    return Object.fromEntries(
        header.split(";").map((part) => {
            const idx = part.indexOf("=");
            if (idx === -1) return [part.trim(), ""];
            return [part.slice(0, idx).trim(), decodeURIComponent(part.slice(idx + 1).trim())];
        })
    );
}

export function issueCsrfToken(res: Response): string {
    const token = crypto.randomBytes(32).toString("hex");
    const isProd = process.env.NODE_ENV === "production";
    res.cookie(CSRF_COOKIE_NAME, token, {
        httpOnly: false,
        sameSite: isProd ? "none" : "lax",
        secure: isProd,
        path: "/",
        maxAge: 8 * 60 * 60 * 1000,
    });
    return token;
}

export function csrfGuard(req: Request, res: Response, next: NextFunction) {
    if (SAFE_METHODS.has(req.method.toUpperCase())) return next();
    if (EXEMPT_PATHS.has(req.path)) return next();

    const cookies = parseCookies(req);
    const cookieToken = cookies[CSRF_COOKIE_NAME] ?? "";
    const headerToken = req.header("x-csrf-token") ?? "";

    if (!cookieToken || !headerToken) {
        return res.status(403).json({ error: "Invalid or missing CSRF token" });
    }

    const a = Buffer.from(cookieToken, "utf8");
    const b = Buffer.from(headerToken, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(403).json({ error: "Invalid or missing CSRF token" });
    }

    return next();
}

