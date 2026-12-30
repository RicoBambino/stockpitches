import type { AdminDb } from '@/lib/billing';
import { UNSUBSCRIBE_LISTS, type UnsubscribeList } from '@/lib/email/unsubscribe';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { messagePage } from '../message-page';
import { stopWeekly } from '../stop-weekly';

const TEXT: Record<UnsubscribeList, { ask: string; done: string }> = {
  weekly: { ask: 'This stops the weekly brief.', done: 'You will not get the weekly brief any more.' },
  digest: { ask: 'This stops the weekly brief.', done: 'You will not get the weekly brief any more.' },
  alerts: { ask: 'This stops the alerts about your stocks.', done: 'You will not get alerts about your stocks any more.' },
};

function read(req: Request): { token: string; list: UnsubscribeList } | null {
  const params = new URL(req.url).searchParams;
  const token = params.get('token') ?? '';
  const list = params.get('list') as UnsubscribeList;
  return /^[0-9a-f]{32,80}$/.test(token) && UNSUBSCRIBE_LISTS.includes(list) ? { token, list } : null;
}

const broken = () =>
  messagePage({
    title: 'This link is not complete',
    body: 'Please open the unsubscribe link from the email again. You can also write to privacy@stockpitches.com and we will do it for you.',
    link: { label: 'Go to StockPitches', href: '/' },
    status: 400,
  });

/** Only asks. Mail scanners open every link, and they must not unsubscribe anyone. */
export async function GET(req: Request) {
  const request = read(req);
  if (!request) return broken();
  return messagePage({
    title: 'Unsubscribe?',
    body: TEXT[request.list].ask,
    confirmLabel: 'Unsubscribe',
    link: { label: 'Keep it', href: '/' },
  });
}

async function leave(db: AdminDb, { token, list }: { token: string; list: UnsubscribeList }): Promise<void> {
  if (list === 'alerts') {
    const { error } = await db.from('alert_preferences').update({ instant_alerts: false }).eq('unsubscribe_token', token);
    if (error) throw new Error(error.message);
    return;
  }
  let email: string | undefined;
  if (list === 'weekly') {
    const { data, error } = await db.from('newsletter_subscribers').select('email').eq('unsubscribe_token', token).maybeSingle();
    if (error) throw new Error(error.message);
    email = data?.email;
  } else {
    const { data, error } = await db
      .from('alert_preferences')
      .update({ weekly_digest: false })
      .eq('unsubscribe_token', token)
      .select('user_id')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data) {
      const profile = await db.from('profiles').select('email').eq('id', data.user_id).maybeSingle();
      if (profile.error) throw new Error(profile.error.message);
      email = profile.data?.email;
    }
  }
  if (email) await stopWeekly(db, email);
}

/** Both the button above and the one-click unsubscribe of mail apps (RFC 8058) end here. */
export async function POST(req: Request) {
  const request = read(req);
  if (!request) return broken();
  try {
    const db = createSupabaseAdminClient();
    if (!db) throw new Error('Supabase is not configured');
    await leave(db, request);
  } catch (err) {
    console.error('[unsubscribe]', err instanceof Error ? err.message : err);
    return messagePage({
      title: 'Please try again',
      body: 'We could not save that just now. Please try once more in a minute, or write to privacy@stockpitches.com.',
      status: 503,
    });
  }
  return messagePage({
    title: 'You are unsubscribed',
    body: TEXT[request.list].done,
    link: { label: 'Go to StockPitches', href: '/' },
  });
}
