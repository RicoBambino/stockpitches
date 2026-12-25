import { NextResponse } from 'next/server';
import { getAllCompanies, getAllPitches, getPlatformStats } from '@/lib/repository';
import { createSupabasePublicClient } from '@/lib/supabase/server';
import type { ScreenerFilters } from '@/lib/types';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const filters: ScreenerFilters = {
    q: searchParams.get('q') ?? undefined,
    country: searchParams.get('country') ?? undefined,
    sector: searchParams.get('sector') ?? undefined,
    theme: searchParams.get('theme') ?? undefined,
    stance: (searchParams.get('stance') as ScreenerFilters['stance']) ?? undefined,
    sort: (searchParams.get('sort') as ScreenerFilters['sort']) ?? 'conviction',
  };

  // Query live Supabase `stockpitches` schema when configured
  const supabase = createSupabasePublicClient();
  if (supabase) {
    let query = supabase
      .from('companies')
      .select(
        'id,ticker,slug,name,exchange,country,country_slug,sector,sector_slug,industry,currency,current_price,price_change_1d_pct,market_cap_usd_m,pe_ratio,ev_ebitda,fcf_yield_pct,roic_pct,conviction_score,consensus_score,author_alpha_score,quality_score,valuation_score,verdict,themes,pitch_count,long_count,short_count,avg_alpha_pct,latest_pitch_at,updated_at'
      );

    if (filters.country && filters.country !== 'all') {
      query = query.eq('country_slug', filters.country);
    }
    if (filters.sector && filters.sector !== 'all') {
      query = query.eq('sector_slug', filters.sector);
    }
    if (filters.theme && filters.theme !== 'all') {
      query = query.contains('themes', [filters.theme]);
    }
    if (filters.q && filters.q.trim()) {
      const q = filters.q.trim();
      query = query.or(`name.ilike.%${q}%,ticker.ilike.%${q}%,sector.ilike.%${q}%`);
    }

    const orderCol =
      filters.sort === 'pitches'
        ? 'pitch_count'
        : filters.sort === 'alpha'
          ? 'avg_alpha_pct'
          : filters.sort === 'latest'
            ? 'latest_pitch_at'
            : filters.sort === 'az'
              ? 'name'
              : 'conviction_score';
    query = query.order(orderCol, { ascending: filters.sort === 'az' });

    const { data, error } = await query;
    if (!error && data && data.length > 0) {
      return NextResponse.json({
        meta: {
          source: 'StockPitches.com Live Supabase API (stockpitches schema)',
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
      source: 'StockPitches.com Autonomous Engine API v1',
      totalCompanies: companies.length,
      totalPitches: pitches.length,
      lastUpdatedAt: stats.lastUpdatedAt,
      storage: 'local-snapshot',
    },
    companies,
  });
}
