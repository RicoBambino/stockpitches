import type { FeedEvent } from '@/engine/events';
import { tally, withAftermath, type AlertAftermath, type Tally } from '@/lib/aftermath';
import { buildAlertsForUser, type AlertStore } from '@/lib/inbox';
import { portfolioOf } from '@/lib/portfolio';
import type { DailyBar } from '@/lib/types';

/** The alerts a reader would have had over the past year, each with what the stock did afterwards. */
export const REPLAY_DAYS = 365;

export interface Replay {
  items: AlertAftermath[];
  /** Alerts that said something was wrong, by what the stock did next against the index. */
  bad: Tally;
  good: Tally;
}

export function buildReplay(
  tickers: string[],
  events: FeedEvent[],
  store: AlertStore,
  dailyPrices: Record<string, DailyBar[]>,
  asOf: string
): Replay {
  const alerts = buildAlertsForUser(portfolioOf(tickers), events, store, new Date(Date.parse(asOf) - REPLAY_DAYS * 86_400_000));
  const items = withAftermath(alerts, dailyPrices);
  return { items, bad: tally(items, 'negative'), good: tally(items, 'positive') };
}
