import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  cacheComponents: true,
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
    ];
  },
  allowedDevOrigins: [
    ...(process.env.ALLOWED_DEV_ORIGINS || "agatech.indevs.in")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ],
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
      allowedOrigins: [
        ...(process.env.ALLOWED_ORIGINS || process.env.ALLOWED_DEV_ORIGINS || "agatech.indevs.in")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ],
    },
  },
};

export default nextConfig;
