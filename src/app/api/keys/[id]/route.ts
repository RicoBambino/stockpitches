import { z } from 'zod';
import { getServerEntitlement } from '@/lib/auth';
import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { accountsOffline, fail, json, signInFirst, unexpected } from '../../respond';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const db = createSupabaseAdminClient();
  if (!db || !isSupabaseConfigured()) return accountsOffline();
  try {
    const { userId } = await getServerEntitlement();
    if (!userId) return signInFirst();
    const id = z.guid().safeParse((await params).id);
    if (!id.success) return fail(404, 'We could not find that key.');
    const { data, error } = await db
      .from('api_keys')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id.data)
      .eq('user_id', userId)
      .is('revoked_at', null)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? json({ ok: true }) : fail(404, 'We could not find that key. It may already be revoked.');
  } catch (err) {
    return unexpected('api keys', err);
  }
}
