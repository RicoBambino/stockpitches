import { getServerEntitlement } from '@/lib/auth';
import { buildAlertsForUser, changeSinceNotes, reachedPriceAlerts, type AlertItem } from '@/lib/inbox';
import { EMPTY_PORTFOLIO, PortfolioSchema } from '@/lib/portfolio';
import { groupsFor } from '@/lib/market-groups';
import { storeFor } from '@/lib/outside';
import { getCoverageCards } from '@/lib/repository';
import { newScreenMatches } from '@/lib/screener';
import { freeCutoff, visibleEvents } from '@/lib/signals';
import { fail, json, unexpected } from '../respond';

const INBOX_DAYS = 60;

export interface InboxAnswer {
  items: AlertItem[];
  /** Newer changes on the reader's list that the free plan sees later. Only the number is sent. */
  hidden: number;
  /** Price alert id to the day it was reached. */
  reached: Record<string, string>;
  /** Note id to the price change since it was written, in percent. */
  sinceNote: Record<string, number>;
  asOf: string;
}

/** Built from the list the browser sends, so it works before anybody has an account. Nothing is stored. */
export async function POST(req: Request) {
  try {
    const body: unknown = await req.json().catch(() => null);
    const parsed = PortfolioSchema.safeParse(body && typeof body === 'object' ? { ...EMPTY_PORTFOLIO, ...body } : null);
    if (!parsed.success) return fail(400, 'We could not read that list.');
    const portfolio = parsed.data;
    const [{ isPro }, { store, events }] = await Promise.all([getServerEntitlement(), storeFor(portfolio)]);
    const since = new Date(Date.parse(store.lastUpdatedAt) - INBOX_DAYS * 86_400_000);
    const reached = reachedPriceAlerts(portfolio.priceAlerts, store.dailyPrices);
    const matches = newScreenMatches(portfolio.screens, getCoverageCards());
    const extras = { reached, matches, today: new Date().toISOString().slice(0, 10) };
    const cutoff = freeCutoff(store.lastUpdatedAt);
    const all = buildAlertsForUser(portfolio, events, store, since, { ...extras, groups: groupsFor(portfolio) });
    const visible = visibleEvents(events, isPro, cutoff);
    const items = isPro ? all : buildAlertsForUser(portfolio, visible, store, since, { ...extras, groups: groupsFor(portfolio, cutoff), freePlan: true });
    return json({
      items,
      hidden: all.length - items.length,
      reached: Object.fromEntries(reached),
      sinceNote: changeSinceNotes(portfolio.notes, store.dailyPrices),
      asOf: store.lastUpdatedAt,
    } satisfies InboxAnswer);
  } catch (err) {
    return unexpected('inbox', err);
  }
}
