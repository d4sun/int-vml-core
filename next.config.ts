import type { NextConfig } from "next"
import { SECURITY_HEADERS } from "./lib/security/headers"

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: SECURITY_HEADERS.map((h) => ({ ...h })),
      },
    ]
  },
}

export default nextConfig
