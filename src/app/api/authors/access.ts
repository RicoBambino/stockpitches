import { getServerEntitlement } from '@/lib/auth';
import type { AdminDb } from '@/lib/billing';
import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { accountsOffline, signInFirst } from '../respond';

/** Everyone signed in, on any plan. */
export async function authorSession(): Promise<{ db: AdminDb; userId: string } | { stop: Response }> {
  const db = createSupabaseAdminClient();
  if (!db || !isSupabaseConfigured()) return { stop: accountsOffline() };
  const { userId } = await getServerEntitlement();
  return userId ? { db, userId } : { stop: signInFirst() };
}
