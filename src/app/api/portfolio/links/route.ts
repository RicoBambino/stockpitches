import { z } from 'zod';
import { getServerEntitlement } from '@/lib/auth';
import { EMPTY_PORTFOLIO, type Portfolio } from '@/lib/portfolio';
import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { accountsOffline, fail, json, signInFirst, unexpected } from '../../respond';

const BodySchema = z.object({ on: z.boolean() });

/**
 * Makes, replaces or switches off the private links. This is the only place the key changes: an
 * ordinary save from a tab that still holds an old key must never bring that key back.
 */
export async function POST(req: Request) {
  const admin = createSupabaseAdminClient();
  if (!isSupabaseConfigured() || !admin) return accountsOffline();
  try {
    const { userId } = await getServerEntitlement();
    if (!userId) return signInFirst();
    const body = BodySchema.safeParse(await req.json().catch(() => null));
    if (!body.success) return fail(400, 'We could not read that request.');
    const { data, error: readError } = await admin
      .from('user_portfolios')
      .select('doc')
      .eq('user_id', userId)
      .maybeSingle<{ doc: Partial<Portfolio> }>();
    if (readError) throw new Error(readError.message);
    const feedKey = body.data.on ? crypto.randomUUID() : null;
    const { error } = await admin
      .from('user_portfolios')
      .upsert({ user_id: userId, doc: { ...EMPTY_PORTFOLIO, ...data?.doc, feedKey }, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    return json({ feedKey });
  } catch (err) {
    return unexpected('private links', err);
  }
}
