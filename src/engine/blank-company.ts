import { UNCLASSIFIED_SECTOR } from '@/engine/reported';
import { tidyName, type SecIssuer } from '@/engine/sec-universe';
import { slugify } from '@/lib/format';
import type { Company } from '@/lib/types';

/** The part of the address that stands for a stock nobody has pitched. */
export const slugOf = (ticker: string) => ticker.toLowerCase().replace(/[^a-z0-9-]/g, '-');

/** A listed company before anything has been read about it. */
export function blankCompany(issuer: SecIssuer, now: string): Company {
  const slug = slugOf(issuer.ticker);
  return {
    id: `co-${slug}`,
    ticker: issuer.ticker,
    slug,
    name: tidyName(issuer.name),
    exchange: 'US Listed',
    country: 'United States',
    countrySlug: 'united-states',
    countryCode: 'US',
    sector: UNCLASSIFIED_SECTOR,
    sectorSlug: slugify(UNCLASSIFIED_SECTOR),
    industry: 'Not classified',
    cik: issuer.cik,
    currency: 'USD',
    benchmarkTicker: 'IWM',
    currentPrice: 0,
    priceChange1dPct: 0,
    marketCapUsdM: 0,
    peRatio: null,
    evEbitda: null,
    fcfYieldPct: null,
    revenueGrowthYoyPct: null,
    operatingMarginPct: null,
    roicPct: null,
    netDebtEbitda: null,
    dilutedShares: null,
    ttmRevenueUsdM: null,
    ttmEbitdaUsdM: null,
    ttmFcfUsdM: null,
    upsideTargetPct: null,
    description: `${issuer.name} (${issuer.ticker}) files with the US Securities and Exchange Commission under CIK ${issuer.cik}.`,
    convictionScore: 0,
    consensusScore: 0,
    authorAlphaScore: 0,
    qualityScore: 0,
    valuationScore: 0,
    verdict: 'Watchlist',
    themes: [],
    aiSummary: '',
    aiBullCase: [],
    aiBearCase: [],
    aiCatalysts: [],
    aiRisks: [],
    secHighlights: [],
    insiderTrades: [],
    sparkline: [],
    pitchCount: 0,
    longCount: 0,
    shortCount: 0,
    avgAlphaPct: 0,
    latestPitchAt: now,
    updatedAt: now,
  };
}
