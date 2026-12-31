import { NextResponse } from 'next/server';
import { alertsSince, renderAlertEmail } from '@/lib/alerts';
import type { AdminDb } from '@/lib/billing';
import { emailConfigured, postalAddress, sendBatch, type OutgoingEmail } from '@/lib/email/send';
import { unsubscribeUrl } from '@/lib/email/unsubscribe';
import { buildAlertsForUser, LASTING_KEYS, reachedPriceAlerts, settledKeys } from '@/lib/inbox';
import { storeFor } from '@/lib/outside';
import { getCoverageCards } from '@/lib/repository';
import { newScreenMatches } from '@/lib/screener';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { isAuthorizedCron, unauthorizedCron } from '../authorize';
import { must, optedIn } from '@/lib/readers';

export const maxDuration = 60;

/** Events older than the alert window can never be sent again, so their records can go. */
const KEEP_DAYS = 30;
const AT_ONCE = 10;

interface Pending {
  email: OutgoingEmail;
  ref: { userId: string; keys: string[] };
}

async function run(db: AdminDb, now: Date) {
  const cards = getCoverageCards();
  const today = now.toISOString().slice(0, 10);
  const pending: Pending[] = [];
  let checked = 0;

  for await (const page of optedIn(db, 'instant_alerts')) {
    const readers = page.filter((r) => r.isPro);
    checked += readers.length;
    for (let i = 0; i < readers.length; i += AT_ONCE) {
      await Promise.all(
        readers.slice(i, i + AT_ONCE).map(async ({ userId, email, portfolio, preference }) => {
          const { store, events } = await storeFor(portfolio);
          const rows = must(await db.from('alert_deliveries').select('event_key').eq('user_id', userId));
          const delivered = new Set(rows.map((r) => r.event_key as string));
          const matches = newScreenMatches(portfolio.screens, cards);
          const settled = settledKeys(portfolio, store, delivered, matches);
          if (settled.length) {
            const { error } = await db.from('alert_deliveries').delete().eq('user_id', userId).in('event_key', settled);
            if (error) throw new Error(error.message);
          }
          const since = alertsSince(now, preference.instant_alerts_since);
          const reached = reachedPriceAlerts(portfolio.priceAlerts, store.dailyPrices);
          const alerts = buildAlertsForUser(portfolio, events, store, since, { reached, matches, today }).filter(
            (a) => !delivered.has(a.key)
          );
          if (!alerts.length) return;
          const leave = unsubscribeUrl('alerts', preference.unsubscribe_token);
          pending.push({
            email: {
              to: email,
              unsubscribeUrl: leave,
              ...renderAlertEmail(alerts, { unsubscribeUrl: leave, postalAddress: postalAddress() }),
            },
            ref: { userId, keys: alerts.map((a) => a.key) },
          });
        })
      );
    }
  }

  // A fixed order gives a repeated run the same batches, which Resend then recognizes and drops.
  pending.sort((a, b) => a.ref.userId.localeCompare(b.ref.userId));
  const result = await sendBatch(pending, async (accepted) => {
    const rows = accepted.flatMap(({ userId, keys }) => keys.map((event_key) => ({ user_id: userId, event_key })));
    const { error } = await db
      .from('alert_deliveries')
      .upsert(rows, { onConflict: 'user_id,event_key', ignoreDuplicates: true });
    // Stop here. Sending more without a record would repeat it all tomorrow.
    if (error) throw new Error(`Emails went out but were not recorded: ${error.message}`);
  });

  let expired = db
    .from('alert_deliveries')
    .delete()
    .lt('sent_at', new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString());
  for (const prefix of LASTING_KEYS) expired = expired.not('event_key', 'like', `${prefix}%`);
  await expired;
  return { checked, ...result };
}

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) return unauthorizedCron();
  const db = createSupabaseAdminClient();
  if (!db) return NextResponse.json({ ok: false, reason: 'Supabase is not configured' }, { status: 503 });
  if (!emailConfigured()) return NextResponse.json({ ok: false, reason: 'RESEND_API_KEY is not set' }, { status: 503 });
  try {
    const result = await run(db, new Date());
    return NextResponse.json({ ok: result.failed === 0, ...result });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unknown error';
    console.error('[cron alerts]', reason);
    return NextResponse.json({ ok: false, reason }, { status: 500 });
  }
}
