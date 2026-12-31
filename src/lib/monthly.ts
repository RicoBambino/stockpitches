import type { AdminDb } from '@/lib/billing';
import { reachedPriceAlerts } from '@/lib/inbox';
import { groupsFor } from '@/lib/market-groups';
import { buildMonth, type MonthReport } from '@/lib/month';
import { storeFor } from '@/lib/outside';
import { must } from '@/lib/readers';
import { barsWithIndex } from '@/lib/repository';
import type { Portfolio } from '@/lib/portfolio';

/** Kept with the alerts already sent, so nobody gets the same month twice. */
export const monthKey = (month: string) => `month:${month}`;

export async function hadMonth(db: AdminDb, userIds: string[], month: string): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const rows = must(await db.from('alert_deliveries').select('user_id').in('user_id', userIds).eq('event_key', monthKey(month)));
  return new Set(rows.map((r) => r.user_id as string));
}

/** The month as this reader's own page shows it. */
export async function monthFor(portfolio: Portfolio, month: string): Promise<MonthReport> {
  const { store, events } = await storeFor(portfolio);
  return buildMonth(portfolio, events, store, barsWithIndex(events.map((e) => e.ticker)), month, {
    reached: reachedPriceAlerts(portfolio.priceAlerts, store.dailyPrices),
    groups: groupsFor(portfolio),
  });
}
