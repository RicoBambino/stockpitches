import { inPoints } from '@/lib/format';
import { MIN_SESSIONS_TO_SCORE, measureCall } from '@/engine/calls';
import type { EnrichedStore } from '@/engine/enrich';
import { median, MIN_CALLS_TO_RANK } from '@/engine/track-record';
import type { Call, DailyBar } from '@/lib/types';

/** One call of the year, measured no later than its last trading day. */
export interface YearCall {
  call: Call;
  returnPct: number;
  alphaPct: number;
}

export interface Tally {
  scored: number;
  averagePct: number | null;
  middlePct: number | null;
  aheadPct: number | null;
}

export interface YearGroup extends Tally {
  key: string;
  label: string;
  calls: number;
}

export interface YearReview extends Tally {
  year: number;
  /** The last day the results run to. */
  until: string;
  finished: boolean;
  calls: number;
  authors: number;
  stocks: number;
  averageReturnPct: number | null;
  best: YearCall[];
  worst: YearCall[];
  months: YearGroup[];
  sectors: YearGroup[];
  sides: YearGroup[];
  checks: YearGroup[];
  /** Authors with enough scored calls to say anything, best average first. */
  authorResults: YearGroup[];
}

const SHOWN = 5;
const round1 = (v: number) => Math.round(v * 10) / 10;
const mean = (xs: number[]) => (xs.length ? round1(xs.reduce((s, x) => s + x, 0) / xs.length) : null);

function tally(results: YearCall[]): Tally {
  const alphas = results.map((r) => r.alphaPct);
  const middle = median(alphas);
  return {
    scored: alphas.length,
    averagePct: mean(alphas),
    middlePct: middle === null ? null : round1(middle),
    aheadPct: alphas.length ? Math.round((alphas.filter((a) => a > 0).length / alphas.length) * 100) : null,
  };
}

const MONTHS = Array.from({ length: 12 }, (_, m) =>
  new Date(Date.UTC(2000, m, 1)).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })
);

const CHECK_LABELS: Partial<Record<Call['health'], string>> = {
  intact: 'SEC checks pass',
  played_out: 'SEC checks pass',
  under_pressure: 'Mixed SEC checks',
  broken: 'SEC checks fail',
};

export const yearsWithCalls = (calls: Call[]) =>
  [...new Set(calls.map((c) => Number(c.publishedAt.slice(0, 4))))].sort((a, b) => b - a);

/**
 * Every call published in one calendar year. Prices after December 31 are ignored, so a finished year
 * reads the same whenever the page is opened.
 */
export function reviewYear(store: Pick<EnrichedStore, 'calls' | 'dailyPrices'>, year: number): YearReview | null {
  const calls = store.calls.filter((c) => c.publishedAt.startsWith(`${year}-`));
  if (!calls.length) return null;
  const end = `${year}-12-31`;
  const cut = new Map<string, DailyBar[]>();
  const barsFor = (ticker: string) => {
    if (!cut.has(ticker))
      cut.set(
        ticker,
        (store.dailyPrices[ticker] ?? []).filter((b) => b.date <= end)
      );
    return cut.get(ticker)!;
  };
  const results = calls.flatMap((call): YearCall[] => {
    const bench = barsFor(call.benchmarkTicker).length ? barsFor(call.benchmarkTicker) : barsFor('SPY');
    const perf = measureCall(call.publishedAt, call.direction, barsFor(call.ticker), bench);
    return perf && perf.sessionsOpen >= MIN_SESSIONS_TO_SCORE
      ? [{ call, returnPct: perf.returnPct, alphaPct: perf.alphaPct }]
      : [];
  });

  const group = (keyOf: (c: Call) => string | null, labelOf: (c: Call) => string = (c) => keyOf(c)!): YearGroup[] => {
    const groups = new Map<string, { label: string; calls: number; results: YearCall[] }>();
    for (const c of calls) {
      const key = keyOf(c);
      if (key === null) continue;
      const g = groups.get(key) ?? { label: labelOf(c), calls: 0, results: [] };
      g.calls += 1;
      groups.set(key, g);
    }
    for (const r of results) {
      const key = keyOf(r.call);
      if (key !== null) groups.get(key)!.results.push(r);
    }
    return [...groups].map(([key, g]) => ({ key, label: g.label, calls: g.calls, ...tally(g.results) }));
  };
  const byAverage = (a: YearGroup, b: YearGroup) => b.averagePct! - a.averagePct!;

  const ranked = [...results].sort((a, b) => b.alphaPct - a.alphaPct);
  const lastDay = store.dailyPrices.SPY?.filter((b) => b.date <= end).at(-1)?.date ?? end;
  return {
    year,
    until: lastDay,
    // Markets close on December 31, so a later price means the year is complete.
    finished: (store.dailyPrices.SPY?.at(-1)?.date ?? '') > end || lastDay === end,
    calls: calls.length,
    authors: new Set(calls.map((c) => c.authorId)).size,
    stocks: new Set(calls.map((c) => c.ticker)).size,
    ...tally(results),
    averageReturnPct: mean(results.map((r) => r.returnPct)),
    best: ranked.filter((r) => r.alphaPct > 0).slice(0, SHOWN),
    worst: ranked
      .filter((r) => r.alphaPct < 0)
      .slice(-SHOWN)
      .reverse(),
    months: group(
      (c) => c.publishedAt.slice(5, 7),
      (c) => MONTHS[Number(c.publishedAt.slice(5, 7)) - 1]
    ).sort((a, b) => a.key.localeCompare(b.key)),
    sectors: group(
      (c) => c.sectorSlug,
      (c) => c.sector
    )
      .filter((g) => g.scored >= MIN_CALLS_TO_RANK)
      .sort(byAverage),
    sides: group(
      (c) => c.direction,
      (c) => (c.direction === 'long' ? 'Long calls' : 'Short calls')
    ).filter((g) => g.scored > 0),
    checks: group((c) => CHECK_LABELS[c.health] ?? null)
      .filter((g) => g.scored > 0)
      .sort(byAverage),
    authorResults: group(
      (c) => c.authorSlug,
      (c) => c.authorFirm
    )
      .filter((g) => g.scored >= MIN_CALLS_TO_RANK)
      .sort(byAverage),
  };
}

/** The year in one line, for the page, the card and search results. */
export function yearHeadline(r: YearReview): string {
  if (r.averagePct === null) return `${r.calls} calls, too new to score`;
  const side = r.averagePct > 0 ? 'ahead of' : r.averagePct < 0 ? 'behind' : 'level with';
  const gap = r.averagePct === 0 ? '' : `${inPoints(r.averagePct)} `;
  return `The average call ${r.finished ? 'finished' : 'is'} ${gap}${side} the index`;
}
