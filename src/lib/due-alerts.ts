import { alertsSince } from '@/lib/alerts';
import type { AdminDb } from '@/lib/billing';
import { buildAlertsForUser, LASTING_KEYS, reachedPriceAlerts, settledKeys, type AlertItem } from '@/lib/inbox';
import { storeFor } from '@/lib/outside';
import { must, type Reader } from '@/lib/readers';
import { getCoverageCards } from '@/lib/repository';
import { newScreenMatches } from '@/lib/screener';

/** Email and phone each remember what they sent, so one failing never silences the other. */
export type DeliveryTable = 'alert_deliveries' | 'push_deliveries';

/** Events older than the alert window can never be sent again, so their records can go. */
const KEEP_DAYS = 30;

/** What this reader has not been told yet, counting from the moment they switched the channel on. */
export async function dueAlerts(
  db: AdminDb,
  table: DeliveryTable,
  { userId, portfolio }: Pick<Reader, 'userId' | 'portfolio'>,
  switchedOnAt: string | null,
  now: Date
): Promise<AlertItem[]> {
  const { store, events } = await storeFor(portfolio);
  const rows = must(await db.from(table).select('event_key').eq('user_id', userId));
  const delivered = new Set(rows.map((r) => r.event_key as string));
  const matches = newScreenMatches(portfolio.screens, getCoverageCards());
  const settled = settledKeys(portfolio, store, delivered, matches);
  if (settled.length) {
    const { error } = await db.from(table).delete().eq('user_id', userId).in('event_key', settled);
    if (error) throw new Error(error.message);
  }
  const reached = reachedPriceAlerts(portfolio.priceAlerts, store.dailyPrices);
  const today = now.toISOString().slice(0, 10);
  return buildAlertsForUser(portfolio, events, store, alertsSince(now, switchedOnAt), { reached, matches, today }).filter(
    (a) => !delivered.has(a.key)
  );
}

export async function recordDelivered(db: AdminDb, table: DeliveryTable, sent: { userId: string; keys: string[] }[]) {
  const rows = sent.flatMap(({ userId, keys }) => keys.map((event_key) => ({ user_id: userId, event_key })));
  if (!rows.length) return;
  const { error } = await db.from(table).upsert(rows, { onConflict: 'user_id,event_key', ignoreDuplicates: true });
  // Stop here. Sending more without a record would repeat it all next time.
  if (error) throw new Error(`Alerts went out but were not recorded: ${error.message}`);
}

export async function forgetOldDeliveries(db: AdminDb, table: DeliveryTable, now: Date) {
  let expired = db
    .from(table)
    .delete()
    .lt('sent_at', new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString());
  for (const prefix of LASTING_KEYS) expired = expired.not('event_key', 'like', `${prefix}%`);
  await expired;
}
