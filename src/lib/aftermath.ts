import type { AlertItem } from '@/lib/inbox';
import type { DailyBar } from '@/lib/types';

/** Insiders have two business days to report a trade, so nobody could have known sooner. */
const INSIDER_DELAY_DAYS = 4;

const OTHER_WAY = { positive: 'negative', negative: 'positive', neutral: 'neutral' } as const;

export interface AlertAftermath extends AlertItem {
  /** From the first close after the alert to the latest one. Null without prices, or too recent. */
  sincePct: number | null;
  indexPct: number | null;
}

export interface Tally {
  worse: number;
  better: number;
}

export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
const pct = (from: DailyBar, to: DailyBar) => Math.round((to.adjClose / from.adjClose - 1) * 1000) / 10;

function after(bars: DailyBar[] | undefined, day: string): { from: DailyBar; to: DailyBar } | null {
  const from = bars?.find((b) => b.date > day);
  const to = bars?.at(-1);
  return from && to && from !== to ? { from, to } : null;
}

/** Dated alerts, each with what the stock did afterwards. */
export function withAftermath(alerts: AlertItem[], dailyPrices: Record<string, DailyBar[]>): AlertAftermath[] {
  return alerts.map((a) => {
    // A group of insiders is dated by its filings, a single purchase by the trade.
    const known = a.type === 'insider_buying' && a.kind !== 'market' ? addDays(a.date!, INSIDER_DELAY_DAYS) : a.date!;
    const stock = after(dailyPrices[a.ticker], known);
    const index = stock && after(dailyPrices.SPY, known);
    // The list is for an owner, and a short that goes wrong is good news to one.
    const tone = a.ofShort ? OTHER_WAY[a.tone] : a.tone;
    return { ...a, tone, sincePct: stock && pct(stock.from, stock.to), indexPct: index ? pct(index.from, index.to) : null };
  });
}

export const gapOf = (i: AlertAftermath): number | null => (i.sincePct === null || i.indexPct === null ? null : i.sincePct - i.indexPct);

/** How many did worse than the index afterwards. */
export function tally(items: AlertAftermath[], tone: AlertItem['tone']): Tally {
  const gaps = items.filter((i) => i.tone === tone).flatMap((i) => gapOf(i) ?? []);
  const worse = gaps.filter((g) => g < 0).length;
  return { worse, better: gaps.length - worse };
}
