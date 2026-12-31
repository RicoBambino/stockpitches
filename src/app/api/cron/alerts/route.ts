import { NextResponse } from 'next/server';
import { renderAlertEmail } from '@/lib/alerts';
import type { AdminDb } from '@/lib/billing';
import { dueAlerts, forgetOldDeliveries, recordDelivered } from '@/lib/due-alerts';
import { brokerKeys, endLapsed } from '@/lib/broker';
import { emailConfigured, postalAddress, sendBatch, type OutgoingEmail } from '@/lib/email/send';
import { unsubscribeUrl } from '@/lib/email/unsubscribe';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { isAuthorizedCron, unauthorizedCron } from '../authorize';
import { pushKeys, runPush } from '@/lib/push';
import { optedIn } from '@/lib/readers';

export const maxDuration = 60;

const AT_ONCE = 10;

interface Pending {
  email: OutgoingEmail;
  ref: { userId: string; keys: string[] };
}

async function run(db: AdminDb, now: Date) {
  const pending: Pending[] = [];
  let checked = 0;

  for await (const page of optedIn(db, 'instant_alerts')) {
    const readers = page.filter((r) => r.isPro);
    checked += readers.length;
    for (let i = 0; i < readers.length; i += AT_ONCE) {
      await Promise.all(
        readers.slice(i, i + AT_ONCE).map(async ({ userId, email, portfolio, preference }) => {
          const alerts = await dueAlerts(db, 'alert_deliveries', { userId, portfolio }, preference.instant_alerts_since, now);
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
  const result = await sendBatch(pending, (accepted) => recordDelivered(db, 'alert_deliveries', accepted));
  await forgetOldDeliveries(db, 'alert_deliveries', now);
  return { checked, ...result };
}

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) return unauthorizedCron();
  const db = createSupabaseAdminClient();
  if (!db) return NextResponse.json({ ok: false, reason: 'Supabase is not configured' }, { status: 503 });
  const now = new Date();
  // The daily safety net for phones. Their own job runs after every update, and trouble here never stops the email.
  const phones = pushKeys()
    ? await runPush(db, now).catch((err) => {
        console.error('[cron alerts, phones]', err instanceof Error ? err.message : err);
        return 'failed' as const;
      })
    : 'off';
  const brokers = brokerKeys();
  if (brokers) await endLapsed(db, brokers).catch((err) => console.error('[cron alerts, brokers]', err instanceof Error ? err.message : err));
  if (!emailConfigured()) return NextResponse.json({ ok: false, reason: 'RESEND_API_KEY is not set', phones }, { status: 503 });
  try {
    const result = await run(db, now);
    return NextResponse.json({ ok: result.failed === 0 && phones !== 'failed', ...result, phones });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unknown error';
    console.error('[cron alerts]', reason);
    return NextResponse.json({ ok: false, reason }, { status: 500 });
  }
}
