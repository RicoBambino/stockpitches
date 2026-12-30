import type { DailyBar, Stance } from '@/lib/types';

export interface ReturnComputation {
  entryTradeDate: string;
  entryPriceOpen: number;
  latestTradeDate: string;
  latestClose: number;
  priceChange1dPct: number;
  returnSincePitchPct: number;
  benchmarkEntryOpen: number;
  benchmarkReturnPct: number;
  alphaPct: number;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Computes split-adjusted open price for a daily OHLCV bar.
 */
export function splitAdjustedOpen(bar: DailyBar): number {
  if (!bar.close || bar.close <= 0) return bar.open;
  const factor = bar.adjClose / bar.close;
  return Number((bar.open * factor).toFixed(4));
}

/**
 * Computes true 1-day close-to-close percentage change from sorted daily bars.
 */
export function computeOneDayChangePct(bars: DailyBar[]): number {
  if (bars.length < 2) return 0;
  const sorted = [...bars].sort((a, b) => a.date.localeCompare(b.date));
  const prev = sorted[sorted.length - 2];
  const latest = sorted[sorted.length - 1];
  if (!prev.adjClose || prev.adjClose <= 0) return 0;
  return round2(((latest.adjClose - prev.adjClose) / prev.adjClose) * 100);
}

/**
 * Measures return strictly from the NEXT TRADING DAY'S OPEN after `publishedAt`
 * to eliminate announcement-day pop / look-ahead bias, benchmarked against real
 * daily OHLCV bars of `IWM` (small caps) or `SPY` (mid/large caps).
 * Returns null when there is no session after publication yet, or when the benchmark history
 * starts after publication, because the first stored bar would then be an arbitrary entry.
 */
export function computeNextOpenReturn(
  publishedAtIso: string,
  stance: Stance,
  stockBars: DailyBar[],
  benchmarkBars: DailyBar[]
): ReturnComputation | null {
  if (!stockBars.length || !benchmarkBars.length) return null;

  const sortedStock = [...stockBars].sort((a, b) => a.date.localeCompare(b.date));
  const sortedBench = [...benchmarkBars].sort((a, b) => a.date.localeCompare(b.date));
  const pubDate = publishedAtIso.slice(0, 10); // YYYY-MM-DD
  if (sortedBench[0].date > pubDate) return null;

  // Strictly next trading day AFTER publication date (T+1 open)
  const entryBar = sortedStock.find((b) => b.date > pubDate);
  const benchEntry = entryBar && sortedBench.find((b) => b.date >= entryBar.date);
  if (!entryBar || !benchEntry) return null;
  const latestBar = sortedStock[sortedStock.length - 1];
  const benchLatest = sortedBench[sortedBench.length - 1];

  const entryOpen = splitAdjustedOpen(entryBar);
  const benchEntryOpen = splitAdjustedOpen(benchEntry);

  if (entryOpen <= 0 || benchEntryOpen <= 0) return null;

  const rawStockRet = ((latestBar.adjClose - entryOpen) / entryOpen) * 100;
  const directionalReturn = stance === 'short' ? -rawStockRet : rawStockRet;
  const benchRet = ((benchLatest.adjClose - benchEntryOpen) / benchEntryOpen) * 100;
  // Excess return in the direction of the call: a short wins when the stock lags the benchmark.
  const alpha = stance === 'short' ? benchRet - rawStockRet : rawStockRet - benchRet;

  return {
    entryTradeDate: entryBar.date,
    entryPriceOpen: round2(entryOpen),
    latestTradeDate: latestBar.date,
    latestClose: round2(latestBar.adjClose),
    priceChange1dPct: computeOneDayChangePct(sortedStock),
    returnSincePitchPct: round1(directionalReturn),
    benchmarkEntryOpen: round2(benchEntryOpen),
    benchmarkReturnPct: round1(benchRet),
    alphaPct: round1(alpha),
  };
}

/**
 * Builds an aligned, 100% real (zero synthetic sine wave!) cumulative return series
 * from `entryTradeDate` forward for both stock and benchmark.
 */
export function buildAlignedBenchmarkSeries(
  entryTradeDate: string | null,
  stockBars: DailyBar[],
  benchmarkBars: DailyBar[]
): { date: string; stockPct: number; benchmarkPct: number }[] {
  if (stockBars.length < 2 || benchmarkBars.length < 2) return [];
  const sortedStock = [...stockBars].sort((a, b) => a.date.localeCompare(b.date));
  const benchByDate = new Map(benchmarkBars.map((b) => [b.date, b]));

  const startDate = entryTradeDate || sortedStock[0].date;
  const windowStock = sortedStock.filter((b) => b.date >= startDate);
  const seriesSource = windowStock.length >= 2 ? windowStock : sortedStock.slice(-30);

  const firstStock = seriesSource[0];
  const firstBench =
    benchByDate.get(firstStock.date) ??
    benchmarkBars.find((b) => b.date >= firstStock.date) ??
    benchmarkBars[0];

  const stockBase = splitAdjustedOpen(firstStock) || firstStock.adjClose;
  const benchBase = splitAdjustedOpen(firstBench) || firstBench.adjClose;
  if (!stockBase || !benchBase) return [];

  const points: { date: string; stockPct: number; benchmarkPct: number }[] = [];
  let lastBench = firstBench.adjClose;

  for (const bar of seriesSource) {
    const bBar = benchByDate.get(bar.date);
    if (bBar) lastBench = bBar.adjClose;
    points.push({
      date: bar.date,
      stockPct: round2(((bar.adjClose - stockBase) / stockBase) * 100),
      benchmarkPct: round2(((lastBench - benchBase) / benchBase) * 100),
    });
  }

  return points;
}
