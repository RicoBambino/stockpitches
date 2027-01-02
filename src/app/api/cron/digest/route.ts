import { NextResponse } from 'next/server';
import type { AdminDb } from '@/lib/billing';
import { buildDigest, digestHasNews, renderDigest } from '@/lib/digest';
import { recordDelivered, untoldCases } from '@/lib/due-alerts';
import { emailConfigured, postalAddress, sendBatch, type OutgoingEmail } from '@/lib/email/send';
import { unsubscribeUrl } from '@/lib/email/unsubscribe';
import { buildAlertsForUser, reachedPriceAlerts } from '@/lib/inbox';
import { getLocks } from '@/lib/locks';
import { storeFor } from '@/lib/outside';
import { getEvents, getSetups } from '@/lib/repository';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { isAuthorizedCron, unauthorizedCron } from '../authorize';
import { loadReaders, must, optedIn, PAGE, type Reader } from '@/lib/readers';

export const maxDuration = 60;

/** Below a week, so a retry on Sunday is a repeat and next Sunday is not. */
const MIN_DAYS_BETWEEN = 5;

interface Subscriber {
  id: string;
  email: string;
  unsubscribe_token: string;
  last_digest_on: string | null;
}

type Ref = { table: 'alert_preferences' | 'newsletter_subscribers'; id: string; told?: { userId: string; keys: string[] } };

async function* subscribers(db: AdminDb): AsyncGenerator<Subscriber[]> {
  let after = '00000000-0000-0000-0000-000000000000';
  for (;;) {
    const rows = must(
      await db
        .from('newsletter_subscribers')
        .select('id, email, unsubscribe_token, last_digest_on')
        .eq('confirmed', true)
        .gt('id', after)
        .order('id')
        .limit(PAGE)
        .returns<Subscriber[]>()
    );
    if (rows.length) yield rows;
    if (rows.length < PAGE) return;
    after = rows[rows.length - 1].id;
  }
}

async function run(db: AdminDb, address: string, now: Date) {
  const content = buildDigest(getEvents(), getSetups(), now);
  const today = now.toISOString().slice(0, 10);
  const recent = new Date(now.getTime() - MIN_DAYS_BETWEEN * 86_400_000).toISOString().slice(0, 10);
  const newest = getLocks().at(-1);
  const lock = newest && now.getTime() - Date.parse(newest.lockedAt) < 7 * 86_400_000 ? newest : undefined;
  const pending: { email: OutgoingEmail; ref: Ref }[] = [];
  const seen = new Set<string>();
  let skipped = 0;

  const add = async (to: string, reader: Reader | undefined, leave: string, reason: string, last: string | null, ref: Ref) => {
    if (seen.has(to)) return;
    seen.add(to);
    const own = reader?.isPro ? await storeFor(reader.portfolio, true) : null;
    const all = reader && own
      ? buildAlertsForUser(reader.portfolio, own.events, own.store, new Date(content.from), {
          reached: reachedPriceAlerts(reader.portfolio.priceAlerts, own.store.dailyPrices),
          today,
        })
      : [];
    const personal = reader ? await untoldCases(db, reader.userId, all) : all;
    if ((last && last > recent) || !digestHasNews(content, personal)) {
      skipped += 1;
      return;
    }
    const message = renderDigest(content, { unsubscribeUrl: leave, postalAddress: address, personal, reason, lock });
    const keys = personal.filter((a) => a.kind === 'case').map((a) => a.key);
    pending.push({ email: { to, unsubscribeUrl: leave, ...message }, ref: { ...ref, ...(reader && { told: { userId: reader.userId, keys } }) } });
  };

  for await (const page of optedIn(db, 'weekly_digest')) {
    for (const { preference, ...reader } of page) {
      await add(
        reader.email,
        reader,
        unsubscribeUrl('digest', preference.unsubscribe_token),
        'You get this because the weekly brief is switched on in your StockPitches account.',
        preference.last_digest_on,
        { table: 'alert_preferences', id: reader.userId }
      );
    }
  }
  for await (const page of subscribers(db)) {
    // Pro readers get their own stocks first even if they only ever used the public sign-up box.
    const readers = new Map((await loadReaders(db, 'email', page.map((s) => s.email))).map((r) => [r.email, r]));
    for (const s of page) {
      await add(
        s.email,
        readers.get(s.email),
        unsubscribeUrl('weekly', s.unsubscribe_token),
        'You get this because you signed up for the weekly brief.',
        s.last_digest_on,
        { table: 'newsletter_subscribers', id: s.id }
      );
    }
  }

  const result = await sendBatch(pending, async (accepted) => {
    for (const table of ['alert_preferences', 'newsletter_subscribers'] as const) {
      const ids = accepted.filter((r) => r.table === table).map((r) => r.id);
      if (!ids.length) continue;
      const { error } = await db
        .from(table)
        .update({ last_digest_on: today })
        .in(table === 'alert_preferences' ? 'user_id' : 'id', ids);
      if (error) throw new Error(`Emails went out but were not recorded: ${error.message}`);
    }
    await recordDelivered(db, 'alert_deliveries', accepted.flatMap((r) => (r.told ? [r.told] : [])));
  });
  return { from: content.from, to: content.to, events: content.events.length, recipients: seen.size, skipped, ...result };
}

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) return unauthorizedCron();
  const refuse = (reason: string) => NextResponse.json({ ok: false, sent: 0, reason }, { status: 503 });
  const db = createSupabaseAdminClient();
  if (!db) return refuse('Supabase is not configured');
  if (!emailConfigured()) return refuse('RESEND_API_KEY is not set');
  const address = postalAddress();
  if (!address) {
    return refuse('COMPANY_POSTAL_ADDRESS is not set. Marketing email must carry a postal address, so nothing was sent.');
  }
  try {
    const result = await run(db, address, new Date());
    return NextResponse.json({ ok: result.failed === 0, ...result });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unknown error';
    console.error('[cron digest]', reason);
    return NextResponse.json({ ok: false, reason }, { status: 500 });
  }
}
