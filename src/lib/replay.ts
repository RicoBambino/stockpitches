import type { FeedEvent } from '@/engine/events';
import { buildAlertsForUser, type AlertItem, type AlertStore } from '@/lib/inbox';
import { portfolioOf } from '@/lib/portfolio';
import type { DailyBar } from '@/lib/types';

/** The alerts a reader would have had over the past year, each with what the stock did afterwards. */
export const REPLAY_DAYS = 365;
/** Insiders have two business days to report a trade, so nobody could have known sooner. */
const INSIDER_DELAY_DAYS = 4;

const OTHER_WAY = { positive: 'negative', negative: 'positive', neutral: 'neutral' } as const;

export interface ReplayItem extends AlertItem {
  /** From the first close after the alert to the latest one. Null without prices, or too recent. */
  sincePct: number | null;
  indexPct: number | null;
}

export interface Replay {
  items: ReplayItem[];
  /** Alerts that said something was wrong, by what the stock did next against the index. */
  bad: { worse: number; better: number };
  good: { worse: number; better: number };
}

const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
const pct = (from: DailyBar, to: DailyBar) => Math.round((to.adjClose / from.adjClose - 1) * 1000) / 10;

function after(bars: DailyBar[] | undefined, day: string): { from: DailyBar; to: DailyBar } | null {
  const from = bars?.find((b) => b.date > day);
  const to = bars?.at(-1);
  return from && to && from !== to ? { from, to } : null;
}

export function buildReplay(
  tickers: string[],
  events: FeedEvent[],
  store: AlertStore,
  dailyPrices: Record<string, DailyBar[]>,
  asOf: string
): Replay {
  const alerts = buildAlertsForUser(portfolioOf(tickers), events, store, new Date(Date.parse(asOf) - REPLAY_DAYS * 86_400_000));
  const items = alerts.map((a): ReplayItem => {
    const known = a.type === 'insider_buying' ? addDays(a.date!, INSIDER_DELAY_DAYS) : a.date!;
    const stock = after(dailyPrices[a.ticker], known);
    const index = stock && after(dailyPrices.SPY, known);
    // The list is for an owner, and a short that goes wrong is good news to one.
    const tone = a.ofShort ? OTHER_WAY[a.tone] : a.tone;
    return { ...a, tone, sincePct: stock && pct(stock.from, stock.to), indexPct: index ? pct(index.from, index.to) : null };
  });
  const tally = (tone: AlertItem['tone']) => {
    const judged = items.filter((i) => i.tone === tone && i.sincePct !== null && i.indexPct !== null);
    const worse = judged.filter((i) => i.sincePct! < i.indexPct!).length;
    return { worse, better: judged.length - worse };
  };
  return { items, bad: tally('negative'), good: tally('positive') };
}
