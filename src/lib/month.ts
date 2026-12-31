import type { FeedEvent } from '@/engine/events';
import { gapOf, tally, withAftermath, type AlertAftermath, type Tally } from '@/lib/aftermath';
import { buildAlertsForUser, type AlertExtras, type AlertItem, type AlertStore } from '@/lib/inbox';
import type { Portfolio } from '@/lib/portfolio';
import type { DailyBar } from '@/lib/types';

/** How many months back a reader can look. Filings are only read closely for a little longer than that. */
export const MONTHS = 6;
/** In the first days of a month there is nothing to say about it yet. */
export const EARLY_DAYS = 3;
const HIGHLIGHTS = 3;

export interface MonthReport {
  /** Such as 2026-12. */
  month: string;
  /** Everything dated in the month, newest first. */
  items: AlertAftermath[];
  /** Those after which the stock moved furthest from the index, whichever way it went. */
  highlights: AlertAftermath[];
  bad: Tally;
  good: Tally;
  /** Stocks on the list with nothing to report. */
  quiet: string[];
  /** Stocks on the list whose filings we have not got, so that nothing can be said about them. */
  unread: string[];
  /** Checks, price alerts and cases that stand triggered now, whenever that happened. */
  open: AlertItem[];
}

export const monthBefore = (month: string): string => new Date(Date.parse(`${month}-01`) - 86_400_000).toISOString().slice(0, 7);

/** Newest first. */
export function lastMonths(day: string, count = MONTHS): string[] {
  const months = [day.slice(0, 7)];
  while (months.length < count) months.push(monthBefore(months.at(-1)!));
  return months;
}

/** The month a visitor most likely wants to see. */
export const defaultMonth = (day: string) => (Number(day.slice(8, 10)) <= EARLY_DAYS ? monthBefore(day.slice(0, 7)) : day.slice(0, 7));

/** The month to write about on this day, or null when it is not the time for it. */
export const monthDue = (now: Date): string | null => (now.getUTCDate() <= EARLY_DAYS ? monthBefore(now.toISOString().slice(0, 7)) : null);

export const monthName = (month: string, style: 'long' | 'short' = 'long') =>
  new Intl.DateTimeFormat('en-US', { month: style, timeZone: 'UTC' }).format(new Date(`${month}-15`));

export function buildMonth(
  portfolio: Portfolio,
  events: FeedEvent[],
  store: AlertStore,
  dailyPrices: Record<string, DailyBar[]>,
  month: string,
  extras: AlertExtras = {}
): MonthReport {
  const alerts = buildAlertsForUser(portfolio, events, store, new Date(`${month}-01`), extras);
  const items = withAftermath(
    alerts.filter((a) => a.date?.startsWith(month) && a.kind !== 'note'),
    dailyPrices
  ).sort((a, b) => b.date!.localeCompare(a.date!));
  const moved = items
    .filter((i) => i.tone !== 'neutral' && gapOf(i) !== null)
    .sort((a, b) => Math.abs(gapOf(b)!) - Math.abs(gapOf(a)!));
  const seen = new Set<string>();
  const open = alerts.filter((a) => a.date === null && a.kind !== 'note' && a.kind !== 'screen');
  const busy = new Set([...items, ...open].map((i) => i.ticker));
  const read = new Set(store.companies.map((c) => c.ticker));
  const rest = portfolio.positions.map((p) => p.ticker).filter((t) => !busy.has(t));
  return {
    month,
    items,
    highlights: moved.filter((i) => !seen.has(i.ticker) && seen.add(i.ticker)).slice(0, HIGHLIGHTS),
    bad: tally(items, 'negative'),
    good: tally(items, 'positive'),
    quiet: rest.filter((t) => read.has(t)),
    unread: rest.filter((t) => !read.has(t)),
    open,
  };
}

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** "14 changes, 5 of them warnings", for a heading and the subject of the email. */
export function monthWords({ items, quiet }: Pick<MonthReport, 'items' | 'quiet'>): string {
  const bad = items.filter((i) => i.tone === 'negative').length;
  if (!items.length) return quiet.length ? `Nothing to report on ${count(quiet.length, 'stock')}` : 'Nothing to report';
  return `${count(items.length, 'change')}${bad ? `, ${bad} of them ${bad === 1 ? 'a warning' : 'warnings'}` : ''}`;
}

/** Under this many, "1 of 1" would read like a record. */
export const ENOUGH = 3;

/** What happened after the warnings, said the same way whether they looked right or wrong. */
export function afterWords({ worse, better }: Tally): string | null {
  const total = worse + better;
  return total >= ENOUGH ? `After ${worse} of ${total} the stock did worse than the S&P 500, after ${better} it did better.` : null;
}
