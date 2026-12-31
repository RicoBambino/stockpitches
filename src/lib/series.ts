import { splitAdjustedOpen } from '@/engine/returns';
import { getDailyBars } from '@/lib/repository';
import type { DailyBar } from '@/lib/types';

/** The S&P 500 fund every mixed comparison is measured against. */
export const INDEX = 'SPY';
export const SERIES_RANGES = { '3m': 63, '6m': 126, '1y': 252 } as const;
export type SeriesRange = keyof typeof SERIES_RANGES;

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Closing prices on each of `dates`, carrying the last one over a day without a trade. */
function closesOn(dates: string[], bars: DailyBar[]): number[] {
  const byDate = new Map(bars.map((b) => [b.date, b.adjClose]));
  let last = byDate.get(dates[0]) ?? 0;
  return dates.map((d) => (last = byDate.get(d) ?? last));
}

const datesFor = (range: SeriesRange) =>
  getDailyBars(INDEX)
    .slice(-(SERIES_RANGES[range] + 1))
    .map((b) => b.date);

export interface ChangeSeries {
  dates: string[];
  series: { ticker: string; values: number[] }[];
  /** The stock whose short price history moved the start of the chart, if one did. */
  shortenedBy: string | null;
  missing: string[];
}

/** Percent change from a shared first day. Prices themselves never leave the server. */
export function compareSeries(tickers: string[], range: SeriesRange): ChangeSeries {
  let dates = datesFor(range);
  const listed = tickers.map((ticker) => ({ ticker, bars: getDailyBars(ticker) }));
  const missing = listed.filter((l) => l.bars.length < 2).map((l) => l.ticker);
  const usable = listed.filter((l) => l.bars.length >= 2);
  let shortenedBy: string | null = null;
  for (const { ticker, bars } of usable) {
    if (bars[0].date > dates[0]) {
      dates = dates.filter((d) => d >= bars[0].date);
      shortenedBy = ticker;
    }
  }
  if (dates.length < 2 || !usable.length) return { dates: [], series: [], shortenedBy, missing };
  const series = [...usable, { ticker: INDEX, bars: getDailyBars(INDEX) }].map(({ ticker, bars }) => {
    const closes = closesOn(dates, bars);
    return { ticker, values: closes.map((c) => round1((c / closes[0] - 1) * 100)) };
  });
  return { dates, series, shortenedBy, missing };
}

export interface MixResult {
  dates: string[];
  mix: number[];
  index: number[];
  /** Holdings without a full year of prices. The rest are scaled up to fill their place. */
  leftOut: string[];
  /** The two holdings that moved most alike over six months, when they did so clearly. */
  closest: { a: string; b: string; correlation: number } | null;
}

function correlation(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / n;
  const mb = b.reduce((s, v) => s + v, 0) / n;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < n; i += 1) {
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

const CLOSE_ENOUGH = 0.6;
/** Pairs grow with the square of the list, so only the largest holdings are compared. */
const MAX_PAIRED = 40;

/** What today's mix would have done over the past year, bought once and left alone. */
export function mixSeries(holdings: { ticker: string; weight: number }[]): MixResult | null {
  const dates = datesFor('1y');
  const full = holdings
    .map((h) => ({ ...h, bars: getDailyBars(h.ticker) }))
    .filter((h) => h.bars.length && h.bars[0].date <= dates[0] && h.weight > 0);
  const leftOut = holdings.map((h) => h.ticker).filter((t) => !full.some((f) => f.ticker === t));
  const total = full.reduce((s, h) => s + h.weight, 0);
  if (!total || dates.length < 2) return null;

  const paths = full.map((h) => ({ ticker: h.ticker, weight: h.weight / total, closes: closesOn(dates, h.bars) }));
  const mix = dates.map((_, i) => round1(paths.reduce((s, p) => s + p.weight * (p.closes[i] / p.closes[0] - 1), 0) * 100));
  const spy = closesOn(dates, getDailyBars(INDEX));

  const moves = [...paths]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_PAIRED)
    .map((p) => {
      const recent = p.closes.slice(-(SERIES_RANGES['6m'] + 1));
      return { ticker: p.ticker, daily: recent.slice(1).map((c, i) => c / recent[i] - 1) };
    });
  let closest: MixResult['closest'] = null;
  for (let i = 0; i < moves.length; i += 1) {
    for (let j = i + 1; j < moves.length; j += 1) {
      const c = correlation(moves[i].daily, moves[j].daily);
      if (c >= CLOSE_ENOUGH && c > (closest?.correlation ?? 0)) {
        closest = { a: moves[i].ticker, b: moves[j].ticker, correlation: Math.round(c * 100) / 100 };
      }
    }
  }
  return { dates, mix, index: spy.map((c) => round1((c / spy[0] - 1) * 100)), leftOut, closest };
}

/**
 * Percent change, so a page never ships a raw price series to the browser. A range that starts at a
 * call is based on that day's open, which makes the line end on the same figure as the scored return.
 */
export function chartRange(ticker: string, benchmark: string, entryDate: string | null, sessions = Infinity) {
  const index = new Map(getDailyBars(benchmark).map((b) => [b.date, b]));
  const bars = getDailyBars(ticker)
    .filter((b) => index.has(b.date) && (!entryDate || b.date >= entryDate))
    .slice(-sessions);
  if (bars.length < 2) return null;
  const change = (series: DailyBar[]) => {
    const base = entryDate ? splitAdjustedOpen(series[0]) : series[0].adjClose;
    return series.map((b) => round1((b.adjClose / base - 1) * 100));
  };
  return {
    dates: bars.map((b) => b.date),
    stock: change(bars),
    benchmark: change(bars.map((b) => index.get(b.date)!)),
  };
}
