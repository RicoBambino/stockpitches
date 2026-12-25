import type { DailyBar } from '@/lib/types';

export interface MarketDataProvider {
  name: string;
  isCommercialLicensed: boolean;
  fetchDailyHistory(ticker: string, fromDate: string): Promise<DailyBar[]>;
}

/**
 * Commercial Provider #1: Tiingo (US equities + ETFs, commercial redistribution license available)
 * Env: TIINGO_API_KEY
 */
async function fetchTiingoDaily(
  ticker: string,
  fromDate: string,
  apiKey: string
): Promise<DailyBar[]> {
  const url = `https://api.tiingo.com/tiingo/daily/${encodeURIComponent(
    ticker
  )}/prices?startDate=${fromDate}&format=json`;
  const res = await fetch(url, {
    headers: { Authorization: `Token ${apiKey}` },
    cache: 'no-store',
  });
  if (!res.ok) return [];
  const rows = (await res.json()) as Array<{
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
    adjClose: number;
    volume: number;
  }>;
  return rows
    .filter((r) => r.close > 0 && r.adjClose > 0)
    .map((r) => ({
      date: r.date.slice(0, 10),
      open: Number(r.open),
      high: Number(r.high),
      low: Number(r.low),
      close: Number(r.close),
      adjClose: Number(r.adjClose),
      volume: Number(r.volume ?? 0),
      source: 'tiingo',
    }));
}

/**
 * Commercial Provider #2: EODHD (US + Canadian TSX/TSXV small caps, commercial plans available)
 * Env: EODHD_API_KEY
 */
async function fetchEodhdDaily(
  ticker: string,
  fromDate: string,
  apiKey: string
): Promise<DailyBar[]> {
  const sym = ticker.includes('.') ? ticker : `${ticker}.US`;
  const url = `https://eodhd.com/api/eod/${encodeURIComponent(
    sym
  )}?from=${fromDate}&fmt=json&api_token=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return [];
  const rows = (await res.json()) as Array<{
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
    adjusted_close: number;
    volume: number;
  }>;
  return rows
    .filter((r) => r.close > 0 && r.adjusted_close > 0)
    .map((r) => ({
      date: r.date.slice(0, 10),
      open: Number(r.open),
      high: Number(r.high),
      low: Number(r.low),
      close: Number(r.close),
      adjClose: Number(r.adjusted_close),
      volume: Number(r.volume ?? 0),
      source: 'eodhd',
    }));
}

export const CORE_BENCHMARKS = [
  { ticker: 'IWM', label: 'Russell 2000 (Small Cap)', color: '#2563eb' },
  { ticker: 'SPY', label: 'S&P 500', color: '#7c3aed' },
  { ticker: 'QQQ', label: 'Nasdaq-100', color: '#d97706' },
  { ticker: 'DIA', label: 'Dow Jones 30', color: '#0891b2' },
  { ticker: 'VTI', label: 'Total US Market', color: '#db2777' },
  { ticker: 'EWC', label: 'MSCI Canada', color: '#ea580c' },
] as const;

/**
 * Non-commercial development bootstrap ONLY (used strictly when neither TIINGO_API_KEY
 * nor EODHD_API_KEY is configured; fetches TRUE daily OHLCV bars `interval=1d&range=2y`).
 */
async function fetchDevBootstrapDaily(ticker: string): Promise<DailyBar[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      ticker
    )}?interval=1d&range=2y`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StockPitchesDevBootstrap/2.0)' },
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = await res.json();
    const result = data?.chart?.result?.[0];
    const ts: number[] = result?.timestamp ?? [];
    const q = result?.indicators?.quote?.[0];
    const adj: (number | null)[] =
      result?.indicators?.adjclose?.[0]?.adjclose ?? q?.close ?? [];

    const bars: DailyBar[] = [];
    for (let i = 0; i < ts.length; i++) {
      const open = q?.open?.[i];
      const high = q?.high?.[i];
      const low = q?.low?.[i];
      const close = q?.close?.[i];
      const adjClose = adj?.[i] ?? close;
      if (
        typeof open === 'number' &&
        typeof close === 'number' &&
        typeof adjClose === 'number' &&
        close > 0 &&
        adjClose > 0
      ) {
        bars.push({
          date: new Date(ts[i] * 1000).toISOString().slice(0, 10),
          open: Number(open.toFixed(4)),
          high: Number((high ?? close).toFixed(4)),
          low: Number((low ?? close).toFixed(4)),
          close: Number(close.toFixed(4)),
          adjClose: Number(adjClose.toFixed(4)),
          volume: Number(q?.volume?.[i] ?? 0),
          source: 'dev-bootstrap',
        });
      }
    }
    return bars;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetches latest 1-day 5-minute intraday session bars for the `1D` chart view.
 */
export async function fetchIntradayOneDay(ticker: string): Promise<DailyBar[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      ticker
    )}?interval=5m&range=1d`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StockPitchesDevBootstrap/2.0)' },
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = await res.json();
    const result = data?.chart?.result?.[0];
    const ts: number[] = result?.timestamp ?? [];
    const q = result?.indicators?.quote?.[0];
    const bars: DailyBar[] = [];
    for (let i = 0; i < ts.length; i++) {
      const close = q?.close?.[i];
      const open = q?.open?.[i] ?? close;
      if (typeof close === 'number' && close > 0) {
        const dt = new Date(ts[i] * 1000);
        const label = dt.toISOString().slice(0, 16).replace('T', ' ');
        bars.push({
          date: label,
          open: Number((open ?? close).toFixed(4)),
          high: Number((q?.high?.[i] ?? close).toFixed(4)),
          low: Number((q?.low?.[i] ?? close).toFixed(4)),
          close: Number(close.toFixed(4)),
          adjClose: Number(close.toFixed(4)),
          volume: Number(q?.volume?.[i] ?? 0),
          source: 'intraday-1d',
        });
      }
    }
    return bars;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export function getActiveMarketProvider(): MarketDataProvider {
  const tiingoKey = process.env.TIINGO_API_KEY;
  if (tiingoKey && tiingoKey.trim().length > 8) {
    return {
      name: 'Tiingo Commercial Daily OHLCV',
      isCommercialLicensed: true,
      fetchDailyHistory: (ticker, fromDate) => fetchTiingoDaily(ticker, fromDate, tiingoKey),
    };
  }

  const eodhdKey = process.env.EODHD_API_KEY;
  if (eodhdKey && eodhdKey.trim().length > 8) {
    return {
      name: 'EODHD Commercial Daily OHLCV',
      isCommercialLicensed: true,
      fetchDailyHistory: (ticker, fromDate) => fetchEodhdDaily(ticker, fromDate, eodhdKey),
    };
  }

  return {
    name: 'Dev Bootstrap Daily OHLCV (Add TIINGO_API_KEY or EODHD_API_KEY for commercial launch)',
    isCommercialLicensed: false,
    fetchDailyHistory: (ticker) => fetchDevBootstrapDaily(ticker),
  };
}
