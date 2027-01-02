import { NextResponse } from 'next/server';
import { renderAlertEmail } from '@/lib/alerts';
import type { AdminDb } from '@/lib/billing';
import { dueAlerts, forgetOldDeliveries, recordDelivered } from '@/lib/due-alerts';
import { brokerKeys, endLapsed } from '@/lib/broker';
import { emailConfigured, postalAddress, sendBatch, type OutgoingEmail } from '@/lib/email/send';
import { unsubscribeUrl } from '@/lib/email/unsubscribe';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { isAuthorizedCron, unauthorizedCron } from '../authorize';
import { monthDue } from '@/lib/month';
import { renderMonthEmail } from '@/lib/month-email';
import { hadMonth, monthFor, monthKey } from '@/lib/monthly';
import { pushKeys, runPush } from '@/lib/push';
import { optedIn } from '@/lib/readers';

export const maxDuration = 300;
/** Tidying up may take this long, and what is left waits for the next day. */
const BROKERS_MS = 30_000;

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

/** In the first days of a month: one page about the last one, for readers who had alerts on during it. */
async function runMonthly(db: AdminDb, now: Date) {
  const month = monthDue(now);
  if (!month) return null;
  const ended = now.toISOString().slice(0, 7);
  const pending: Pending[] = [];
  for await (const page of optedIn(db, 'instant_alerts')) {
    const readers = page.filter((r) => r.isPro && (r.preference.instant_alerts_since ?? '') < ended);
    const had = await hadMonth(db, readers.map((r) => r.userId), month);
    const due = readers.filter((r) => !had.has(r.userId));
    for (let i = 0; i < due.length; i += AT_ONCE) {
      await Promise.all(
        due.slice(i, i + AT_ONCE).map(async ({ userId, email, portfolio, preference }) => {
          const leave = unsubscribeUrl('alerts', preference.unsubscribe_token);
          const mail = renderMonthEmail(await monthFor(portfolio, month), { unsubscribeUrl: leave, postalAddress: postalAddress() });
          if (mail) pending.push({ email: { to: email, unsubscribeUrl: leave, ...mail }, ref: { userId, keys: [monthKey(month)] } });
        })
      );
    }
  }
  pending.sort((a, b) => a.ref.userId.localeCompare(b.ref.userId));
  return sendBatch(pending, (accepted) => recordDelivered(db, 'alert_deliveries', accepted));
}

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) return unauthorizedCron();
  const db = createSupabaseAdminClient();
  if (!db) return NextResponse.json({ ok: false, reason: 'Supabase is not configured' }, { status: 503 });
  const now = new Date();
  // Email goes first, because nothing else sends it. Trouble in one part never stops the others.
  const email = emailConfigured()
    ? await run(db, now).catch((err) => {
        const reason = err instanceof Error ? err.message : 'Unknown error';
        console.error('[cron alerts]', reason);
        return { reason };
      })
    : null;
  const month = emailConfigured()
    ? await runMonthly(db, now).catch((err) => {
        console.error('[cron alerts, month]', err instanceof Error ? err.message : err);
        return 'failed' as const;
      })
    : null;
  // The daily safety net for phones. Their own job runs after every update.
  const phones = pushKeys()
    ? await runPush(db, now).catch((err) => {
        console.error('[cron alerts, phones]', err instanceof Error ? err.message : err);
        return 'failed' as const;
      })
    : 'off';
  const brokers = brokerKeys();
  if (brokers) await endLapsed(db, brokers, Date.now() + BROKERS_MS).catch((err) => console.error('[cron alerts, brokers]', err instanceof Error ? err.message : err));
  if (!email) return NextResponse.json({ ok: false, reason: 'RESEND_API_KEY is not set', phones }, { status: 503 });
  if ('reason' in email) return NextResponse.json({ ok: false, ...email, phones, month }, { status: 500 });
  const monthOk = month !== 'failed' && !month?.failed;
  return NextResponse.json({ ok: email.failed === 0 && monthOk && phones !== 'failed', ...email, phones, month });
}
