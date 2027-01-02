import { z } from 'zod';
import type { DailyBar } from '@/lib/types';

/**
 * One holding as the browser sends it. `size` is the share count divided by the total, so the server
 * learns proportions and never amounts.
 */
export const HoldingSchema = z.object({
  ticker: z.string().max(12),
  size: z.number().positive().max(1),
  costBasis: z.number().positive().max(1e7).nullable(),
  boughtOn: z.iso.date(),
});
export type HoldingInput = z.infer<typeof HoldingSchema>;

export interface HoldingResult {
  ticker: string;
  /** The day the comparison starts. */
  from: string;
  /** Bought before our prices begin, so it is measured from their first day. */
  late: boolean;
  /** A split or a very large payout since then. Prices alone cannot tell the two apart. */
  unsure: boolean;
  /** In units of `size`. The browser turns them back into dollars. */
  cost: number;
  value: number;
  indexValue: number;
  returnPct: number;
  indexPct: number;
}

export interface ResultsAnswer {
  holdings: HoldingResult[];
  /** Stocks we have no prices for, or that were bought after the last close. */
  missing: string[];
  total: { cost: number; value: number; indexValue: number; returnPct: number; indexPct: number } | null;
  dates: string[];
  /** Profit so far as a share of all the money put in. */
  mine: number[];
  index: number[];
  pricesFrom: string | null;
}

const round1 = (v: number) => Math.round(v * 10) / 10;
/** Adjusted prices move by dividends and by splits. A step this large is a split, which a broker's cost already reflects. */
const MOST_DIVIDENDS = 1.3;

const payouts = (then: DailyBar, now: DailyBar) => now.adjClose / then.adjClose / (now.close / then.close);
const fits = (step: number) => step >= 0.99 && step <= MOST_DIVIDENDS;

/** What a dollar at `then` became by `now`, dividends included. */
function growth(then: DailyBar, now: DailyBar, costBasis: number | null): number {
  if (!costBasis) return now.adjClose / then.adjClose;
  const dividends = payouts(then, now);
  return (now.close / costBasis) * (dividends >= 1 && dividends <= MOST_DIVIDENDS ? dividends : 1);
}

/** The reader's stocks against the same dollars put into the index on the same days. */
export function measureHoldings(
  inputs: HoldingInput[],
  dailyPrices: Record<string, DailyBar[]>,
  indexTicker: string
): ResultsAnswer {
  const index = dailyPrices[indexTicker] ?? [];
  const missing: string[] = [];
  const paths: { result: HoldingResult; at: (date: string) => number; indexAt: (date: string) => number }[] = [];

  for (const h of inputs) {
    const bars = dailyPrices[h.ticker] ?? [];
    const start = bars.findIndex((b) => b.date >= h.boughtOn);
    const begin = start < 0 ? -1 : index.findIndex((b) => b.date >= bars[start].date);
    if (start < 0 || begin < 0 || bars[start].adjClose <= 0) {
      missing.push(h.ticker);
      continue;
    }
    const late = start === 0 && h.boughtOn < bars[0].date;
    // The reader's own cost only fits the day they bought. From any other day, that day's close counts.
    const basis = late ? null : h.costBasis;
    const cost = h.size * (basis ?? bars[start].close);
    const closes = new Map(bars.slice(start).map((b) => [b.date, b]));
    const indexBars = new Map(index.slice(begin).map((b) => [b.date, b]));
    let lastBar = bars[start];
    let lastIndex = index[begin];
    const at = (date: string) => cost * growth(bars[start], (lastBar = closes.get(date) ?? lastBar), basis);
    const indexAt = (date: string) => cost * growth(index[begin], (lastIndex = indexBars.get(date) ?? lastIndex), null);
    const value = cost * growth(bars[start], bars[bars.length - 1], basis);
    const indexValue = cost * growth(index[begin], index[index.length - 1], null);
    paths.push({
      at,
      indexAt,
      result: {
        ticker: h.ticker,
        from: bars[start].date,
        late,
        unsure: !fits(payouts(bars[start], bars[bars.length - 1])),
        cost,
        value,
        indexValue,
        returnPct: round1((value / cost - 1) * 100),
        indexPct: round1((indexValue / cost - 1) * 100),
      },
    });
  }

  const holdings = paths.map((p) => p.result);
  const pricesFrom = index[0]?.date ?? null;
  if (!holdings.length) return { holdings, missing, total: null, dates: [], mine: [], index: [], pricesFrom };
  const sum = (pick: (r: HoldingResult) => number) => holdings.reduce((s, r) => s + pick(r), 0);
  const cost = sum((r) => r.cost);
  const value = sum((r) => r.value);
  const indexValue = sum((r) => r.indexValue);
  const first = holdings.reduce((d, r) => (r.from < d ? r.from : d), holdings[0].from);
  const dates = index.filter((b) => b.date >= first).map((b) => b.date);
  const profit = (pick: (p: (typeof paths)[number], date: string) => number) =>
    dates.map((d) => round1((paths.reduce((s, p) => (d < p.result.from ? s : s + pick(p, d) - p.result.cost), 0) / cost) * 100));
  return {
    holdings,
    missing,
    total: {
      cost,
      value,
      indexValue,
      returnPct: round1((value / cost - 1) * 100),
      indexPct: round1((indexValue / cost - 1) * 100),
    },
    dates,
    mine: profit((p, d) => p.at(d)),
    index: profit((p, d) => p.indexAt(d)),
    pricesFrom,
  };
}
