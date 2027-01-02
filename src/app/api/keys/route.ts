import { connection } from 'next/server';
import { z } from 'zod';
import { API_KEY_COLUMNS, canCreateKey, generateApiKey, toApiKeyRow } from '@/lib/api-keys';
import { getServerEntitlement } from '@/lib/auth';
import { PRO_LIMITS } from '@/lib/plans';
import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { accountsOffline, fail, json, signInFirst, unexpected } from '../respond';

const NewKeySchema = z.object({ name: z.string().trim().max(60).default('') });

export async function GET() {
  await connection();
  const db = createSupabaseAdminClient();
  if (!db || !isSupabaseConfigured()) return accountsOffline();
  try {
    const { userId } = await getServerEntitlement();
    if (!userId) return signInFirst();
    const { data, error } = await db
      .from('api_keys')
      .select(API_KEY_COLUMNS)
      .eq('user_id', userId)
      .is('revoked_at', null)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return json({ keys: data.map(toApiKeyRow), limit: PRO_LIMITS.apiKeys });
  } catch (err) {
    return unexpected('api keys', err);
  }
}

export async function POST(req: Request) {
  const db = createSupabaseAdminClient();
  if (!db || !isSupabaseConfigured()) return accountsOffline();
  try {
    const { userId, isPro } = await getServerEntitlement();
    if (!userId) return signInFirst();
    if (!isPro) return fail(402, 'API keys come with Pro.', { upgradeUrl: '/pricing' });
    const parsed = NewKeySchema.safeParse((await req.json().catch(() => null)) ?? {});
    if (!parsed.success) return fail(400, 'Please use a name of up to 60 characters.');

    const { count, error: countError } = await db
      .from('api_keys')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('revoked_at', null);
    if (countError) throw new Error(countError.message);
    if (!canCreateKey(count ?? 0)) {
      return fail(409, `You have ${PRO_LIMITS.apiKeys} active keys, which is the most an account can hold. Revoke one to make room.`);
    }

    const { key, prefix, hash } = generateApiKey();
    const { data, error } = await db
      .from('api_keys')
      .insert({ user_id: userId, name: parsed.data.name, prefix, key_hash: hash })
      .select(API_KEY_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    return json({ key, ...toApiKeyRow(data) }, 201);
  } catch (err) {
    return unexpected('api keys', err);
  }
}
