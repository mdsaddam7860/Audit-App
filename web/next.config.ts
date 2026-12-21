import type { NextConfig } from "next";

// Dev/proxy rewrite: browser calls to /api/* are forwarded to the Express API.
const nextConfig: NextConfig = {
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
