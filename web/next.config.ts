import type { NextConfig } from "next";

// Must be an absolute URL (e.g. https://<api-host>/api). If it is unset or not
// absolute, skip the rewrite instead of failing the build with "Invalid rewrite found".
const apiBase = (process.env.API_BASE_URL ?? "").trim().replace(/\/+$/, "");
const hasValidApiBase = /^https?:\/\//.test(apiBase);

const nextConfig: NextConfig = {
  async rewrites() {
    if (!hasValidApiBase) return [];
    return [
      {
        source: "/api/:path*",
        destination: `${apiBase}/:path*`,
      },
    ];
  },
};

export default nextConfig;
