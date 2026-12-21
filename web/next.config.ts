import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.API_BASE_URL}/:path*`, // e.g. https://audit-app-production-8004349b.up.railway.app/api/:path*
      },
    ];
  },
};

export default nextConfig;