import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: { '/**': ['./data/engine-store.json', './data/reported.json', './data/filings.json', './data/wider.json', './data/listed.json', './data/locks.json', './data/older.json', './data/insider-buys.json', './data/owners.json', './data/risks.json'] },
  async headers() {
    return [
      // Reports on other people's newsletters are for the reader who asked, not for a search engine.
      { source: '/check', has: [{ type: 'query', key: 'site' }], headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] },
    ];
  },
  async redirects() {
    return [
      { source: '/best-stocks', destination: '/setups', permanent: true },
      { source: '/watchlist', destination: '/portfolio', permanent: true },
    ];
  },
};

export default nextConfig;
