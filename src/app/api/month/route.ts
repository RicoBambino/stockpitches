import { getServerEntitlement } from '@/lib/auth';
import { groupsFor } from '@/lib/market-groups';
import { buildMonth, defaultMonth, lastMonths, type MonthReport } from '@/lib/month';
import { storeFor } from '@/lib/outside';
import { EMPTY_PORTFOLIO, PortfolioSchema } from '@/lib/portfolio';
import { barsWithIndex } from '@/lib/repository';
import { freeCutoff, visibleEvents } from '@/lib/signals';
import { reachedPriceAlerts } from '@/lib/inbox';
import { fail, json, unexpected } from '../respond';

export interface MonthAnswer extends MonthReport {
  /** Newest first. */
  months: string[];
  /** Newer changes that the free plan shows later. Only the number is sent. */
  hidden: number;
}

/** Built from the list the browser sends, like the inbox. Nothing is stored. */
export async function POST(req: Request) {
  try {
    const body: unknown = await req.json().catch(() => null);
    const parsed = PortfolioSchema.safeParse(body && typeof body === 'object' ? { ...EMPTY_PORTFOLIO, ...body } : null);
    if (!parsed.success) return fail(400, 'We could not read that list.');
    const portfolio = parsed.data;
    const [{ isPro }, { store, events }] = await Promise.all([getServerEntitlement(), storeFor(portfolio)]);
    const months = lastMonths(store.lastUpdatedAt);
    const asked = new URL(req.url).searchParams.get('month');
    const month = asked && months.includes(asked) ? asked : defaultMonth(store.lastUpdatedAt);
    const extras = { reached: reachedPriceAlerts(portfolio.priceAlerts, store.dailyPrices) };
    const cutoff = freeCutoff(store.lastUpdatedAt);
    const prices = barsWithIndex(events.map((e) => e.ticker));
    const all = buildMonth(portfolio, events, store, prices, month, { ...extras, groups: groupsFor(portfolio) });
    const report = isPro
      ? all
      : {
          ...buildMonth(portfolio, visibleEvents(events, isPro, cutoff), store, prices, month, { ...extras, groups: groupsFor(portfolio, cutoff), freePlan: true }),
          // A stock whose news the free plan shows next week is not a quiet one.
          quiet: all.quiet,
        };
    return json({ ...report, months, hidden: all.items.length - report.items.length } satisfies MonthAnswer);
  } catch (err) {
    return unexpected('month', err);
  }
}
