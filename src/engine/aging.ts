import { splitAdjustedOpen } from '@/engine/returns';
import type { Call, CallDirection, DailyBar } from '@/lib/types';

/** Growth of one dollar in the stock and in its index. Entry 0 is the open the call is scored from. */
export interface CallPath {
  id: string;
  direction: CallDirection;
  stock: number[];
  index: number[];
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export function callPath(call: Call, bars: DailyBar[], benchmarkBars: DailyBar[]): CallPath | null {
  if (!call.entryDate) return null;
  const from = bars.findIndex((b) => b.date === call.entryDate);
  let at = benchmarkBars.findIndex((b) => b.date >= call.entryDate!);
  if (from < 0 || at < 0) return null;
  const stockBase = splitAdjustedOpen(bars[from]);
  const indexBase = splitAdjustedOpen(benchmarkBars[at]);
  if (stockBase <= 0 || indexBase <= 0) return null;
  const stock = [1];
  const index = [1];
  for (const bar of bars.slice(from)) {
    while (at < benchmarkBars.length - 1 && benchmarkBars[at].date < bar.date) at += 1;
    stock.push(bar.adjClose / stockBase);
    index.push(benchmarkBars[at].adjClose / indexBase);
  }
  return { id: call.id, direction: call.direction, stock, index };
}

/**
 * What the call made against its index for someone who bought `delay` sessions late and held for `hold`
 * sessions. Null when the call is not old enough to know.
 */
export function resultAfterDelay(path: CallPath, delay: number, hold: number): number | null {
  const end = delay + hold;
  if (end >= path.stock.length) return null;
  const gap = path.stock[end] / path.stock[delay] - path.index[end] / path.index[delay];
  return (path.direction === 'short' ? -gap : gap) * 100;
}

export interface Spread {
  calls: number;
  averagePct: number;
  middlePct: number;
  /** Calls that beat their index. */
  aheadPct: number;
  /** The middle half of results lies between these two. */
  lowPct: number;
  highPct: number;
}

export function quantile(sorted: number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low);
}

export function spreadOf(results: number[]): Spread | null {
  if (!results.length) return null;
  const sorted = [...results].sort((a, b) => a - b);
  return {
    calls: sorted.length,
    averagePct: round1(sorted.reduce((s, v) => s + v, 0) / sorted.length),
    middlePct: round1(quantile(sorted, 0.5)),
    aheadPct: Math.round((sorted.filter((v) => v > 0).length / sorted.length) * 100),
    lowPct: round1(quantile(sorted, 0.25)),
    highPct: round1(quantile(sorted, 0.75)),
  };
}

export interface AgingCurve {
  sessions: number;
  calls: number;
  /** One value for each session, starting with 0 on the day of entry. */
  average: number[];
  middle: number[];
}

/** The same calls from start to finish, so the line never moves because a different call joined in. */
export function agingCurve(paths: CallPath[], sessions: number): AgingCurve | null {
  const old = paths.filter((p) => p.stock.length > sessions);
  if (!old.length) return null;
  const days = Array.from({ length: sessions + 1 }, (_, k) => spreadOf(old.map((p) => resultAfterDelay(p, 0, k)!))!);
  return { sessions, calls: old.length, average: days.map((d) => d.averagePct), middle: days.map((d) => d.middlePct) };
}

export interface LateBuyer extends Spread {
  delay: number;
}

export const DELAYS = [0, 5, 10, 21, 42];
export const HOLD_SESSIONS = 21;

/** Buying on time against buying later, each held for the same number of sessions. */
export function lateBuyers(paths: CallPath[], delays = DELAYS, hold = HOLD_SESSIONS): LateBuyer[] {
  return delays.flatMap((delay) => {
    const spread = spreadOf(paths.map((p) => resultAfterDelay(p, delay, hold)).filter((v): v is number => v !== null));
    return spread ? [{ delay, ...spread }] : [];
  });
}
