import { NextResponse } from 'next/server';
import { getAllCompanies, getAllPitches, getPlatformStats } from '@/lib/repository';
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

  const companies = getAllCompanies(filters);
  const pitches = getAllPitches();
  const stats = getPlatformStats();

  return NextResponse.json({
    meta: {
      source: 'StockPitches.com Autonomous Engine API v1',
      totalCompanies: companies.length,
      totalPitches: pitches.length,
      lastUpdatedAt: stats.lastUpdatedAt,
    },
    companies,
  });
}
