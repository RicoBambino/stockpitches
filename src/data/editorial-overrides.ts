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
  'p-rss-53jn14': {
    kind: 'coverage',
    reason: 'direction_unclear',
    note: 'About how one drug will be priced. The part anyone can read does not take a side on Lilly stock.',
  },
  'p-rss-mmf705': {
    kind: 'coverage',
    reason: 'direction_unclear',
    note: 'A preview of the Vylor spin-off. The ticker now covers only one of the two businesses it describes, so there is no fair score.',
  },
  'p-rss-x6xfwl': {
    kind: 'call',
    direction: 'short',
    note: 'The author rates Hawkins a short with a $97 target. We had it down as a long.',
  },
  'p-rss-b3537u': {
    kind: 'coverage',
    reason: 'direction_unclear',
    note: 'The author likes Shopify but says to wait for about $130, with the stock near $160. That is not a call to buy it now.',
  },
};

/**
 * Decisions on posts that waited for review because the company was not certain from the headline.
 * `npm run review` lists what is still waiting and prints the lines to add here. These always win over
 * the automatic match. Reject a post only for naming the wrong stock or no single one, never for how
 * the call turned out: the site promises that losing calls stay.
 */
export const REVIEWED_POSTS: Record<string, 'published' | 'rejected'> = {
  'p-rss-m9gwsh': 'published', // Immunic: Busted Biotech, Some Hair
  'p-rss-567tzr': 'published', // ADI Global Distribution: Busted Spinoff, Housing Pessimism
  'p-rss-tz8fxt': 'published', // DS Smith: EMEA Packaging Spinoff from IP
  'p-rss-7ltc6m': 'published', // TSMC: The Toll Road of the AI Economy
  'p-rss-xear7z': 'published', // Braemar Hotels & Resorts: Updated Thoughts
  'p-rss-4di4y0': 'published', // Seritage Growth Properties: Final Stages of Liquidation
  'p-rss-4g6lvn': 'published', // Netflix: "Our Strategy Is Unchanged"
  'p-rss-mmf705': 'published', // Quick Value #331 - Corteva / Vylor Spin-Off
  'p-rss-qw1cxj': 'published', // Braemar Hotels & Resorts: Internalizing Management
  'p-rss-2ipkju': 'published', // Investcorp Credit Management BDC
  'p-rss-tq255s': 'published', // Take-Two Interactive Quick Pitch
  'p-rss-gi8ujq': 'published', // Green Dot: Creating a Standalone BaaS Bank
  'p-rss-woz701': 'published', // Liberty Global: a look back at a closed options trade
  'p-rss-z4jnu9': 'published', // Artiva Biotherapeutics: Busted Biotech
  'p-rss-dd8mgb': 'published', // Fiber to the Wallet (FTTW), about Verizon
  'p-rss-h210dm': 'rejected', // Several stocks, none of them the subject
  'p-rss-bu0d06': 'rejected', // About Evolution AB, not Evotec
  'p-rss-24w9xk': 'rejected', // A podcast about two spin-offs
  'p-rss-tjsv4a': 'rejected', // A podcast about a way of investing, not Kontoor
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
