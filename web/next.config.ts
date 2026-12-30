import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ['10.106.20.*'],
  async redirects() {
    return [{ source: '/thong-ke', destination: '/ca-nhan/thong-ke', permanent: false }];
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 31536000,
  },
  async headers() {
    return [{
      source: '/assets/illustrations/:path*/:file([a-z0-9-]+-v[1-9][0-9]*\\.webp)',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    }];
  },
  experimental: {
    staleTimes: { static: 86400 },
  },
};

export default nextConfig;
