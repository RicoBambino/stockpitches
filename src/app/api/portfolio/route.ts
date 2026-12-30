import { connection } from 'next/server';
import { getServerEntitlement } from '@/lib/auth';
import { EMPTY_PORTFOLIO, PortfolioSchema, type Portfolio } from '@/lib/portfolio';
import { createSupabaseAdminClient, createSupabaseServerClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { accountsOffline, fail, json, signInFirst, unexpected } from '../respond';
import { freeLimitError } from './limits';

export async function GET() {
  await connection();
  if (!isSupabaseConfigured()) return accountsOffline();
  try {
    const { userId } = await getServerEntitlement();
    if (!userId) return signInFirst();
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase!
      .from('user_portfolios')
      .select('doc')
      .eq('user_id', userId)
      .maybeSingle<{ doc: unknown }>();
    if (error) throw new Error(error.message);
    // Never answer a damaged document with an empty one: the page would save that over it.
    return json(data ? PortfolioSchema.parse(data.doc) : EMPTY_PORTFOLIO);
  } catch (err) {
    return unexpected('portfolio', err);
  }
}

export async function PUT(req: Request) {
  const admin = createSupabaseAdminClient();
  if (!isSupabaseConfigured() || !admin) return accountsOffline();
  try {
    const { userId, isPro } = await getServerEntitlement();
    if (!userId) return signInFirst();
    const parsed = PortfolioSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return fail(400, 'We could not read that portfolio, so nothing was saved.', {
        field: parsed.error.issues[0]?.path.join('.') || null,
      });
    }
    if (!isPro) {
      const { data, error } = await admin
        .from('user_portfolios')
        .select('doc')
        .eq('user_id', userId)
        .maybeSingle<{ doc: Partial<Portfolio> }>();
      if (error) throw new Error(error.message);
      const over = freeLimitError(parsed.data, { ...EMPTY_PORTFOLIO, ...data?.doc });
      if (over) return fail(402, over, { upgradeUrl: '/pricing' });
    }
    const { error } = await admin
      .from('user_portfolios')
      .upsert({ user_id: userId, doc: parsed.data, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    return json(parsed.data);
  } catch (err) {
    return unexpected('portfolio', err);
  }
}
