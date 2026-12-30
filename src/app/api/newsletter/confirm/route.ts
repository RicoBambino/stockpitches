import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { messagePage } from '../message-page';

const LINK_DAYS = 7;

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token');
  const db = createSupabaseAdminClient();
  if (!db) {
    return messagePage({
      title: 'Please try again later',
      body: 'We could not reach our records just now, so nothing has changed. Your link will still work.',
      status: 503,
    });
  }

  if (token && /^[0-9a-f]{32,80}$/.test(token)) {
    const { data, error } = await db
      .from('newsletter_subscribers')
      .update({ confirmed: true, confirmed_at: new Date().toISOString(), unsubscribed_at: null })
      .eq('verification_token', token)
      .gt('last_sent_at', new Date(Date.now() - LINK_DAYS * 86_400_000).toISOString())
      .select('id')
      .maybeSingle();
    if (error) {
      console.error('[newsletter confirm]', error.message);
      return messagePage({
        title: 'Please try again',
        body: 'We could not save that just now. Open the link from your email once more in a minute.',
        status: 500,
      });
    }
    if (data) {
      return messagePage({
        title: 'You are on the list',
        body: 'The next weekly brief arrives on Sunday. If the week was quiet, we skip it. Every email has a link to unsubscribe.',
        link: { label: 'Look around the site', href: '/' },
      });
    }
  }
  return messagePage({
    title: 'This link has expired',
    body: 'Links work for 7 days, and only the newest one counts. Please sign up again and we will send you a fresh one.',
    link: { label: 'Go to StockPitches', href: '/' },
    status: 410,
  });
}
