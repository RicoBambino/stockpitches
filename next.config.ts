import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: { '/**': ['./data/engine-store.json'] },
  async redirects() {
    return [
      { source: '/best-stocks', destination: '/setups', permanent: true },
      { source: '/watchlist', destination: '/portfolio', permanent: true },
    ];
  },
};

export default nextConfig;
