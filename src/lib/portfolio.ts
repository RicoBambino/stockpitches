import type { CoverStatus } from '@/engine/dividend';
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
  .regex(/^[A-Z0-9.-]{1,10}$/, 'Use a ticker such as LKQ');

export const PositionSchema = z.object({
  ticker,
  shares: z.number().positive().max(1e9).nullable().default(null),
  costBasis: z.number().positive().max(1e7).nullable().default(null),
  boughtOn: z.iso.date().nullable().default(null),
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

export const PriceAlertSchema = z.object({
  id: z.string().min(1).max(40),
  ticker,
  direction: z.enum(['above', 'below']),
  price: z.number().positive().max(1e7),
  /** The last close when the alert was set. It shows whether the stock has split since. */
  basePrice: z.number().positive().max(1e7),
  createdAt: z.string().max(40),
});

/** A call the reader made. It is measured by the rules in engine/calls.ts, the same as an author's. */
export const OwnCallSchema = z.object({
  id: z.string().min(1).max(40),
  ticker,
  direction: z.enum(['long', 'short']),
  openedOn: z.iso.date(),
  closedOn: z.iso.date().nullable().default(null),
  reason: z.string().max(500).default(''),
  createdAt: z.string().max(40),
});

export const MAX_NOTE = 1000;

/** A line in the reader's journal, with the price on the day so hindsight has less room. */
export const NoteSchema = z.object({
  id: z.string().min(1).max(40),
  ticker,
  text: z.string().max(MAX_NOTE),
  price: z.number().positive().max(1e7).nullable().default(null),
  /** The day the reader wants to look at it again. */
  reviewOn: z.iso.date().nullable().default(null),
  outcome: z.enum(['right', 'wrong']).nullable().default(null),
  createdAt: z.string().max(40),
});

export const SavedScreenSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(60),
  /** The same query string the screener keeps in its address. */
  query: z.string().max(600),
  /** Tickers the reader has already seen in it. Anything else that matches is news. */
  known: z.array(z.string().max(12)).max(400).default([]),
  createdAt: z.string().max(40),
});

/** One author's call that the reader watches: every claim behind it, without writing the checks themselves. */
export const FollowedCaseSchema = z.object({
  id: z.string().min(1).max(40),
  callId: z.string().min(1).max(200),
  /** Claims that had already failed or come true on the day it was followed. Those are not news. */
  known: z.array(z.string().max(200)).max(60).default([]),
  createdAt: z.string().max(40),
});

export const MAX_READ = 600;

/**
 * `priceAlerts` and everything below it came later. They default to empty so older saved copies still
 * load, and the save route keeps the stored value when an older tab leaves one out.
 */
export const PortfolioSchema = z.object({
  positions: z.array(PositionSchema).max(PRO_LIMITS.positions),
  theses: z.array(UserThesisSchema).max(PRO_LIMITS.theses),
  /** Author slugs the reader follows. */
  follows: z.array(z.string().max(80)).max(100),
  priceAlerts: z.array(PriceAlertSchema).max(PRO_LIMITS.priceAlerts).default([]),
  calls: z.array(OwnCallSchema).max(PRO_LIMITS.calls).default([]),
  screens: z.array(SavedScreenSchema).max(PRO_LIMITS.screens).default([]),
  notes: z.array(NoteSchema).max(PRO_LIMITS.notes).default([]),
  cases: z.array(FollowedCaseSchema).max(PRO_LIMITS.cases).default([]),
  /** Wants to hear when several insiders buy the same stock, whether it is on the list or not. */
  marketInsiders: z.boolean().default(false),
  /** The secret half of the reader's private calendar and feed addresses. */
  feedKey: z.uuid().nullable().default(null),
  /** Keys of inbox items already read. */
  read: z.array(z.string().max(160)).max(MAX_READ).default([]),
});

export const ADDED_LATER = ['priceAlerts', 'calls', 'screens', 'notes', 'cases', 'marketInsiders', 'feedKey', 'read'] as const;

/**
 * What a tab sends, completed with what it may not know about. Lists and purchase dates added after it
 * was opened are kept, and the key of the private links always comes from the saved copy.
 */
export function completed(body: unknown, saved: Portfolio): unknown {
  if (!body || typeof body !== 'object') return body;
  const kept = Object.fromEntries(ADDED_LATER.map((key) => [key, saved[key]]));
  const next: Record<string, unknown> = { ...kept, ...body, feedKey: saved.feedKey };
  if (Array.isArray(next.positions)) {
    const dates = new Map(saved.positions.map((p) => [p.ticker, p.boughtOn ?? null]));
    next.positions = next.positions.map((p) =>
      p && typeof p === 'object' && !('boughtOn' in p) ? { ...p, boughtOn: dates.get(p.ticker) ?? null } : p
    );
  }
  return next;
}

export type Position = z.infer<typeof PositionSchema>;
export type UserThesis = z.infer<typeof UserThesisSchema>;
export type PriceAlert = z.infer<typeof PriceAlertSchema>;
export type OwnCall = z.infer<typeof OwnCallSchema>;
export type Note = z.infer<typeof NoteSchema>;
export type SavedScreen = z.infer<typeof SavedScreenSchema>;
export type FollowedCase = z.infer<typeof FollowedCaseSchema>;
export type Portfolio = z.infer<typeof PortfolioSchema>;

export const EMPTY_PORTFOLIO: Portfolio = {
  positions: [],
  theses: [],
  follows: [],
  priceAlerts: [],
  calls: [],
  screens: [],
  notes: [],
  cases: [],
  marketInsiders: false,
  feedKey: null,
  read: [],
};

/** A list that only names stocks, for questions that need nothing else about a reader. */
export const portfolioOf = (tickers: string[]): Portfolio => ({
  ...EMPTY_PORTFOLIO,
  positions: tickers.map((ticker) => ({ ticker, shares: null, costBasis: null, boughtOn: null, note: '', addedAt: '' })),
});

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
  sectorSlug: string;
  marketCapUsdM: number;
  priceChange1dPct: number;
  signal: number | null;
  /** Open-market purchases in the last 180 days. Sales are mostly routine, so they are left out. */
  insiderBuyUsd: number;
  insiderBuyers: number;
  /** When we expect the next quarterly or annual report, estimated from earlier ones. */
  nextReport: string | null;
  calls: CoverageCall[];
  /** Null for a company that pays none, or whose filings do not show it. */
  dividend: { status: CoverStatus; words: string; cut: boolean } | null;
  /** Nobody we follow has pitched it: we have its filings, but no price. */
  outside?: true;
}

/** Enough to name a stock in a search box. */
export interface StockOption {
  ticker: string;
  slug: string;
  name: string;
}

export interface JournalStock extends StockOption {
  price: number;
  /** Our estimate of the next report, so a note can come back when there is something to compare it with. */
  nextReport: string | null;
}
