import { z } from 'zod';
import { PRO_LIMITS } from '@/lib/plans';
import type { Call, Company } from '@/lib/types';

/** Metrics a reader can write their own check against. All come from data already on the dossier. */
export const THESIS_METRICS = {
  revenueGrowthYoyPct: { label: 'Revenue growth', unit: '%', group: 'SEC filings' },
  operatingMarginPct: { label: 'Operating margin', unit: '%', group: 'SEC filings' },
  fcfYieldPct: { label: 'Free cash flow yield', unit: '%', group: 'SEC filings' },
  roicPct: { label: 'Return on invested capital', unit: '%', group: 'SEC filings' },
  netDebtEbitda: { label: 'Net debt to EBITDA', unit: 'x', group: 'SEC filings' },
  peRatio: { label: 'Price to earnings', unit: 'x', group: 'Valuation' },
  evEbitda: { label: 'EV to EBITDA', unit: 'x', group: 'Valuation' },
  currentPrice: { label: 'Share price', unit: '$', group: 'Price' },
} as const;

export type ThesisMetric = keyof typeof THESIS_METRICS;

const ticker = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9.-]{1,10}$/, 'Use a ticker such as TPB');

export const PositionSchema = z.object({
  ticker,
  shares: z.number().positive().max(1e9).nullable().default(null),
  costBasis: z.number().positive().max(1e7).nullable().default(null),
  note: z.string().max(500).default(''),
  addedAt: z.string().max(40),
});

export const UserThesisSchema = z.object({
  id: z.string().min(1).max(40),
  ticker,
  metric: z.enum(Object.keys(THESIS_METRICS) as [ThesisMetric, ...ThesisMetric[]]),
  operator: z.enum(['>=', '<=']),
  target: z.number().min(-1e7).max(1e7),
  note: z.string().max(280).default(''),
  createdAt: z.string().max(40),
});

export const PortfolioSchema = z.object({
  positions: z.array(PositionSchema).max(PRO_LIMITS.positions),
  theses: z.array(UserThesisSchema).max(PRO_LIMITS.theses),
  /** Author slugs the reader follows. */
  follows: z.array(z.string().max(80)).max(100),
});

export type Position = z.infer<typeof PositionSchema>;
export type UserThesis = z.infer<typeof UserThesisSchema>;
export type Portfolio = z.infer<typeof PortfolioSchema>;

export const EMPTY_PORTFOLIO: Portfolio = { positions: [], theses: [], follows: [] };

export type UserThesisStatus = 'holds' | 'fails' | 'no_data';

export function formatMetric(metric: ThesisMetric, value: number): string {
  const { unit } = THESIS_METRICS[metric];
  return unit === '$' ? `$${value.toLocaleString('en-US')}` : `${value}${unit}`;
}

export function describeThesis(t: Pick<UserThesis, 'metric' | 'operator' | 'target'>): string {
  const limit = t.operator === '>=' ? 'at least' : 'at most';
  return `${THESIS_METRICS[t.metric].label} ${limit} ${formatMetric(t.metric, t.target)}`;
}

/** Shared by the portfolio page and the alert emails, so both always give the same answer. */
export function gradeUserThesis(
  t: Pick<UserThesis, 'metric' | 'operator' | 'target'>,
  company: Pick<Company, ThesisMetric> | null | undefined
): { status: UserThesisStatus; observed: number | null } {
  const observed = company?.[t.metric] ?? null;
  if (observed === null || !Number.isFinite(observed) || (t.metric === 'currentPrice' && observed <= 0)) {
    return { status: 'no_data', observed: null };
  }
  const ok = t.operator === '>=' ? observed >= t.target : observed <= t.target;
  return { status: ok ? 'holds' : 'fails', observed };
}

type CoverageCall = Pick<
  Call,
  'id' | 'direction' | 'authorFirm' | 'authorSlug' | 'publishedAt' | 'entryPrice' | 'alphaPct' | 'returnPct' | 'health'
>;

/** What the portfolio page needs to know about each covered stock. */
export interface CoverageCard extends Pick<Company, ThesisMetric> {
  ticker: string;
  slug: string;
  name: string;
  sector: string;
  priceChange1dPct: number;
  signal: number | null;
  /** Open-market purchases in the last 180 days. Sales are mostly routine, so they are left out. */
  insiderBuyUsd: number;
  insiderBuyers: number;
  calls: CoverageCall[];
}
