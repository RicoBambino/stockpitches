import type { AdminDb } from '@/lib/billing';

/**
 * The weekly brief reaches people through the public list or through their account. Leaving means
 * leaving both, whichever email or switch they used.
 */
export async function stopWeekly(db: AdminDb, email: string): Promise<void> {
  const list = await db
    .from('newsletter_subscribers')
    .update({ confirmed: false, verification_token: null, unsubscribed_at: new Date().toISOString() })
    .eq('email', email);
  if (list.error) throw new Error(list.error.message);
  const accounts = await db.from('profiles').select('id').eq('email', email);
  if (accounts.error) throw new Error(accounts.error.message);
  const ids = accounts.data.map((p) => p.id as string);
  if (!ids.length) return;
  const { error } = await db.from('alert_preferences').update({ weekly_digest: false }).in('user_id', ids);
  if (error) throw new Error(error.message);
}
