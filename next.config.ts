import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: { '/**': ['./data/engine-store.json', './data/reported.json', './data/filings.json', './data/wider.json', './data/listed.json', './data/locks.json', './data/older.json'] },
  async redirects() {
    return [
      { source: '/best-stocks', destination: '/setups', permanent: true },
      { source: '/watchlist', destination: '/portfolio', permanent: true },
    ];
  },
};

export default nextConfig;
