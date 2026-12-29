import type { CallDirection, CoverageReason } from '@/lib/types';

/**
 * Manual corrections to the automatic call classifier, keyed by pitch id. Each one is based only on
 * the public headline and excerpt, and is listed on /corrections.
 */
export interface EditorialOverride {
  kind: 'call' | 'coverage';
  direction?: CallDirection;
  reason?: CoverageReason;
  note: string;
}

export const EDITORIAL_OVERRIDES: Record<string, EditorialOverride> = {
  'p-rss-91dqkl': {
    kind: 'coverage',
    reason: 'direction_unclear',
    note: 'A governance critique of Trade Desk’s CEO option grant, not a long pitch.',
  },
  'p-rss-nj9bof': {
    kind: 'coverage',
    reason: 'not_research',
    note: 'A macro podcast episode that mentions MercadoLibre, not a pitch on it.',
  },
};

/**
 * Companies whose trailing filings no longer describe the listed business, so ratios built by
 * dividing today’s price by those filings would mislead.
 */
export const STALE_FUNDAMENTALS: Record<string, string> = {
  CTVA: 'Trailing filings still include the business spun off as Vylor on Oct 1, 2026, so valuation ratios are withheld.',
  SITC: 'The company is winding down through asset sales, so trailing earnings ratios are withheld.',
  SRG: 'The company is in liquidation, so trailing earnings ratios are withheld.',
};
