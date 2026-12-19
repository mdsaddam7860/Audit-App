import path from "node:path";
import type { NextConfig } from "next";

// web/next.config.ts (dev/proxy example)
const nextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://127.0.0.1:4000/api/:path*",
      },
    ];
  },
};
export default nextConfig;

