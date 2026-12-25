import { NextResponse } from 'next/server';
import { getDailyBars } from '@/lib/repository';
import { fetchIntradayOneDay, getActiveMarketProvider } from '@/engine/market-provider';

const TICKER_REGEX = /^[A-Z0-9.\-^]{1,12}$/;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawTicker = (searchParams.get('ticker') || '').trim().toUpperCase();
  const mode = searchParams.get('mode') === 'intraday' ? 'intraday' : 'daily';

  if (!rawTicker || !TICKER_REGEX.test(rawTicker)) {
    return NextResponse.json({ error: 'Invalid ticker symbol.' }, { status: 400 });
  }

  if (mode === 'intraday') {
    const bars = await fetchIntradayOneDay(rawTicker);
    return NextResponse.json(
      { ticker: rawTicker, mode, bars },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } }
    );
  }

  // Return cached daily bars first if present with rich history
  const cached = getDailyBars(rawTicker);
  if (cached.length >= 60) {
    return NextResponse.json(
      { ticker: rawTicker, mode, bars: cached },
      { headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200' } }
    );
  }

  const provider = getActiveMarketProvider();
  const fromDate = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
  const bars = await provider.fetchDailyHistory(rawTicker, fromDate);

  if (!bars.length) {
    return NextResponse.json(
      { error: `No market data found for "${rawTicker}". Try a valid ETF or stock ticker (e.g. QQQ, XLP, XLF, VTI).` },
      { status: 404 }
    );
  }

  return NextResponse.json(
    { ticker: rawTicker, mode, bars },
    { headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200' } }
  );
}
