import dns from "node:dns/promises";
import net from "node:net";

export interface UrlValidationResult {
    ok: boolean;
    reason?: string;
}

function isPrivateOrReservedIp(ip: string): boolean {
    const normalized = ip.replace(/^::ffff:/i, "").toLowerCase();
    const family = net.isIP(normalized);

    if (family === 4) {
        const parts = normalized.split(".").map(Number);
        const [a, b] = parts;
        if (a === 0 || a === 10 || a === 127) return true;
        if (a === 169 && b === 254) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && b === 168) return true;
        if (a === 100 && b >= 64 && b <= 127) return true;
        if (a >= 224) return true;
        return false;
    }

    if (family === 6) {
        if (
            normalized === "::" ||
            normalized === "::1" ||
            normalized.startsWith("fc") ||
            normalized.startsWith("fd") ||
            normalized.startsWith("fe80:") ||
            normalized.startsWith("fec0:") ||
            normalized.startsWith("ff")
        ) {
            return true;
        }
        return false;
    }

    return true;
}

export async function validateExternalUrl(rawUrl: string): Promise<UrlValidationResult> {
    let parsed: URL;
    try {
        parsed = new URL(rawUrl);
    } catch {
        return { ok: false, reason: "invalid URL" };
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { ok: false, reason: "unsupported protocol" };
    }

    const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
        return { ok: false, reason: "blocked hostname" };
    }

    if (net.isIP(hostname)) {
        return isPrivateOrReservedIp(hostname)
            ? { ok: false, reason: "private or reserved IP" }
            : { ok: true };
    }

    try {
        const records = await dns.lookup(hostname, { all: true });
        if (!records.length) {
            return { ok: false, reason: "DNS resolution failed" };
        }
        for (const rec of records) {
            if (isPrivateOrReservedIp(rec.address)) {
                return { ok: false, reason: `resolved private IP ${rec.address}` };
            }
        }
        return { ok: true };
    } catch {
        return { ok: false, reason: "DNS lookup error" };
    }
}
