import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  // Auth-gated app: every route streams dynamic data behind requireUser, so
  // prefetch only the static shell for all routes rather than dynamic payloads.
  partialPrefetching: true,
  turbopack: {
    root: path.resolve(__dirname, ".."),
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000"}/api/:path*`,
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/dean-staff/finalization-queue/:path*",
        destination: "/dean-staff/print-queue/:path*",
        permanent: true,
      },
      {
        source: "/program-chair/program-plans",
        destination: "/program-chair/courses",
        permanent: true,
      },
      {
        source: "/program-chair/course-load",
        destination: "/program-chair/courses",
        permanent: true,
      },
      {
        source: "/admin/program-plans",
        destination: "/admin/course-load",
        permanent: true,
      },
      {
        source: "/admin/course-load/history",
        destination: "/admin/course-load",
        permanent: false,
      },
    ];
  },
  // Temporary Cloudflare tunnel for preview access.
  allowedDevOrigins: [
    "localhost:3000",
    "127.0.0.1",
    "agatech.indevs.in",
    "shopping-down-daniel-hayes.trycloudflare.com",
  ],
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
      allowedOrigins: ["localhost:3000", "agatech.indevs.in", "shopping-down-daniel-hayes.trycloudflare.com"],
    },
  },
};

export default nextConfig;
