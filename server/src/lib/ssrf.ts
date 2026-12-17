import dns from "node:dns/promises";
import net from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "instance-data",
]);

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true; // Link-local & AWS/GCP metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isBlockedIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower.startsWith("::ffff:")) {
    return isPrivateIPv4(lower.replace("::ffff:", ""));
  }
  if (net.isIPv4(lower)) return isPrivateIPv4(lower);
  if (net.isIPv6(lower)) {
    return (
      lower === "::1" ||
      lower === "::" ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe80") ||
      lower.startsWith("ff")
    );
  }
  return true;
}

export async function validateSafeUrl(rawUrl: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Disallowed protocol: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    throw new Error(`Blocked internal hostname: ${hostname}`);
  }

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) throw new Error(`Blocked non-public IP: ${hostname}`);
    return parsed.toString();
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records.length) throw new Error(`DNS resolution failed for ${hostname}`);
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new Error(`Hostname ${hostname} resolved to blocked IP ${rec.address}`);
    }
  }
  return parsed.toString();
}
