import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getServerEntitlement } from '@/lib/auth';
import { getAllCompanies, getAllPitches, getPlatformStats } from '@/lib/repository';
import { createSupabaseAdminClient, createSupabasePublicClient } from '@/lib/supabase/server';
import type { ScreenerFilters } from '@/lib/types';

async function isAuthorizedProApiCaller(req: Request): Promise<boolean> {
  // 1. Check authenticated Pro browser session
  const entitlement = await getServerEntitlement();
  if (entitlement.isPro) return true;

  // 2. Check Pro Bearer API key (`sp_live_...` hashed via SHA-256 against stockpitches.api_keys)
  const auth = req.headers.get('authorization');
  if (!auth?.startsWith('Bearer sp_live_')) return false;

  const rawKey = auth.slice('Bearer '.length).trim();
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  const admin = createSupabaseAdminClient();
  if (!admin) return false;

  const { data: keyRow } = await admin
    .from('api_keys')
    .select('id, user_id, revoked_at')
    .eq('key_hash', keyHash)
    .is('revoked_at', null)
    .maybeSingle();

  if (!keyRow?.user_id) return false;

  const { data: profile } = await admin
    .from('profiles')
    .select('subscription_tier, subscription_status')
    .eq('id', keyRow.user_id)
    .maybeSingle();

  const ok = profile?.subscription_tier === 'pro' && profile?.subscription_status === 'active';
  if (ok) {
    await admin
      .from('api_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', keyRow.id);
  }
  return ok;
}

export async function GET(req: Request) {
  const authorized = await isAuthorizedProApiCaller(req);
  if (!authorized) {
    return NextResponse.json(
      {
        error: 'StockPitches Pro subscription or valid Pro API key (`Authorization: Bearer sp_live_...`) required.',
        upgradeUrl: 'https://stockpitches.com/pricing',
      },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const filters: ScreenerFilters = {
    q: searchParams.get('q') ?? undefined,
    country: searchParams.get('country') ?? undefined,
    sector: searchParams.get('sector') ?? undefined,
    theme: searchParams.get('theme') ?? undefined,
    stance: (searchParams.get('stance') as ScreenerFilters['stance']) ?? undefined,
    sort: (searchParams.get('sort') as ScreenerFilters['sort']) ?? 'conviction',
  };

  const supabase = createSupabasePublicClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('companies')
      .select(
        'id,ticker,slug,name,exchange,country,sector,industry,cik,currency,benchmark_ticker,current_price,price_change_1d_pct,market_cap_usd_m,revenue_growth_yoy_pct,operating_margin_pct,conviction_score,verdict,pitch_count,avg_alpha_pct,updated_at'
      )
      .order('conviction_score', { ascending: false });

    if (!error && data && data.length > 0) {
      return NextResponse.json({
        meta: {
          source: 'StockPitches.com Pro API v1',
          totalCompanies: data.length,
          storage: 'supabase:stockpitches',
        },
        companies: data,
      });
    }
  }

  const companies = getAllCompanies(filters);
  const pitches = getAllPitches();
  const stats = getPlatformStats();

  return NextResponse.json({
    meta: {
      source: 'StockPitches.com Pro API v1',
      totalCompanies: companies.length,
      totalPitches: pitches.length,
      lastUpdatedAt: stats.lastUpdatedAt,
    },
    companies,
  });
}
