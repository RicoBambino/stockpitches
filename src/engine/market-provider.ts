import type { DailyBar } from '@/lib/types';

export interface MarketDataProvider {
  name: string;
  isCommercialLicensed: boolean;
  /** Empty when the stock is unknown or nobody answered. A caller that has to tell the two apart passes `onRefused`. */
  fetchDailyHistory(ticker: string, fromDate: string, onRefused?: () => void): Promise<DailyBar[]>;
}

/** An unknown stock is an answer. Anything else that is not a price is a source that would not give one. */
const isAnswer = (status: number) => status === 404 || status === 400;

const round4 = (v: number) => Math.round(v * 10_000) / 10_000;

/**
 * Commercial Provider #1: Tiingo (US equities + ETFs, commercial redistribution license available)
 * Env: TIINGO_API_KEY
 */
async function fetchTiingoDaily(
  ticker: string,
  fromDate: string,
  apiKey: string,
  onRefused?: () => void
): Promise<DailyBar[]> {
  const url = `https://api.tiingo.com/tiingo/daily/${encodeURIComponent(
    ticker
  )}/prices?startDate=${fromDate}&format=json`;
  const res = await fetch(url, {
    headers: { Authorization: `Token ${apiKey}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    if (!isAnswer(res.status)) onRefused?.();
    return [];
  }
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
      open: round4(Number(r.open)),
      high: round4(Number(r.high)),
      low: round4(Number(r.low)),
      close: round4(Number(r.close)),
      adjClose: round4(Number(r.adjClose)),
      volume: Number(r.volume ?? 0),
    }));
}

/**
 * Commercial Provider #2: EODHD (US + Canadian TSX/TSXV small caps, commercial plans available)
 * Env: EODHD_API_KEY
 */
async function fetchEodhdDaily(
  ticker: string,
  fromDate: string,
  apiKey: string,
  onRefused?: () => void
): Promise<DailyBar[]> {
  const sym = ticker.includes('.') ? ticker : `${ticker}.US`;
  const url = `https://eodhd.com/api/eod/${encodeURIComponent(
    sym
  )}?from=${fromDate}&fmt=json&api_token=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    if (!isAnswer(res.status)) onRefused?.();
    return [];
  }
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
      open: round4(Number(r.open)),
      high: round4(Number(r.high)),
      low: round4(Number(r.low)),
      close: round4(Number(r.close)),
      adjClose: round4(Number(r.adjusted_close)),
      volume: Number(r.volume ?? 0),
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
 * nor EODHD_API_KEY is configured; fetches TRUE daily OHLCV bars from `fromDate` to now).
 */
async function fetchDevBootstrapDaily(ticker: string, fromDate: string, onRefused?: () => void): Promise<DailyBar[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const period1 = Math.floor(Date.parse(fromDate) / 1000);
    const period2 = Math.ceil(Date.now() / 1000);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      ticker
    )}?interval=1d&period1=${period1}&period2=${period2}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StockPitchesDevBootstrap/2.0)' },
      cache: 'no-store',
    });
    if (!res.ok) {
      if (!isAnswer(res.status)) onRefused?.();
      return [];
    }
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
        });
      }
    }
    return bars;
  } catch {
    onRefused?.();
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Merges a fresh fetch into the stored bars. A fresh bar always wins. Stored bars the fetch did not
 * cover are moved onto its basis, because every split or dividend restates all earlier prices and
 * two bases in one series would read as a price move that never happened. Without a shared date
 * the bases cannot be matched, so only the fresh bars are kept.
 */
export function mergeDailyBars(stored: DailyBar[], fresh: DailyBar[]): DailyBar[] {
  if (!fresh.length) return stored;
  const freshByDate = new Map(fresh.map((b) => [b.date, b]));
  const shared = stored.filter((b) => freshByDate.has(b.date)).sort((a, b) => a.date.localeCompare(b.date));
  // The newest stored bar may have been saved mid-session, so it is the last choice as a reference.
  const old = shared[0];
  const kept: DailyBar[] = [];
  if (old) {
    const now = freshByDate.get(old.date)!;
    const split = now.close / old.close;
    const adjustment = now.adjClose / old.adjClose;
    for (const b of stored) {
      if (freshByDate.has(b.date)) continue;
      kept.push({
        ...b,
        open: round4(b.open * split),
        high: round4(b.high * split),
        low: round4(b.low * split),
        close: round4(b.close * split),
        adjClose: round4(b.adjClose * adjustment),
        volume: Math.round(b.volume / split),
      });
    }
  }
  return [...kept, ...fresh].sort((a, b) => a.date.localeCompare(b.date));
}

export function getActiveMarketProvider(): MarketDataProvider {
  const tiingoKey = process.env.TIINGO_API_KEY;
  if (tiingoKey && tiingoKey.trim().length > 8) {
    return {
      name: 'Tiingo',
      isCommercialLicensed: true,
      fetchDailyHistory: (ticker, fromDate, onRefused) => fetchTiingoDaily(ticker, fromDate, tiingoKey, onRefused),
    };
  }

  const eodhdKey = process.env.EODHD_API_KEY;
  if (eodhdKey && eodhdKey.trim().length > 8) {
    return {
      name: 'EODHD',
      isCommercialLicensed: true,
      fetchDailyHistory: (ticker, fromDate, onRefused) => fetchEodhdDaily(ticker, fromDate, eodhdKey, onRefused),
    };
  }

  return {
    name: 'Yahoo Finance, not licensed for commercial use',
    isCommercialLicensed: false,
    fetchDailyHistory: fetchDevBootstrapDaily,
  };
}
