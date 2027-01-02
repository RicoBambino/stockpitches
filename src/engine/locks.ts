import { createHash } from 'node:crypto';
import type { CallDirection, DailyBar } from '@/lib/types';
import { measureCall, MIN_SESSIONS_TO_SCORE, type Performance } from '@/engine/calls';
import type { Setup, SetupId } from '@/engine/setups';

/**
 * Our own screens, saved once a week before anyone knows how they turn out. Every lock carries a code made
 * from its contents and from the code before it, so changing an old week would change every code after it.
 * The codes go out in the weekly email, where we cannot take them back.
 */
export interface LockRow {
  setup: SetupId;
  ticker: string;
  side: CallDirection;
  /** The index fund it is held against. */
  index: string;
  /** Last close when it was saved. Results count from the next opening price instead. */
  close: number | null;
}

export interface Lock {
  no: number;
  lockedAt: string;
  /** Random, so nobody can work out a sealed list by trying every stock. */
  salt: string;
  rows: LockRow[];
  previous: string | null;
  code: string;
}

export const SEALED_DAYS = 28;
const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

export const lockCode = (l: Omit<Lock, 'code'>) =>
  createHash('sha256')
    .update(
      JSON.stringify([l.no, l.lockedAt, l.salt, l.rows.map((r) => [r.setup, r.ticker, r.side, r.index, r.close]), l.previous])
    )
    .digest('hex');

/** Weekends, when no market is open. A missed weekend is made up on the next run. */
export function isLockDue(last: Lock | undefined, now: string): boolean {
  if (!last) return true;
  const age = daysBetween(last.lockedAt, now);
  const weekday = new Date(now).getUTCDay();
  return age >= 8 || (age >= 5 && (weekday === 0 || weekday === 6));
}

export function lockRows(setups: Setup[], about: (ticker: string) => { index: string; close: number | null }): LockRow[] {
  return setups.flatMap((s) => {
    const seen = new Set<string>();
    return s.rows.flatMap((r) => {
      // Authors on both sides leave nothing to be right about.
      if (r.direction === 'mixed' || seen.has(r.ticker)) return [];
      seen.add(r.ticker);
      return [{ setup: s.id, ticker: r.ticker, side: r.direction, ...about(r.ticker) }];
    });
  });
}

export function addLock(locks: Lock[], rows: LockRow[], now: string, salt: string): Lock[] {
  const last = locks.at(-1);
  const open = { no: (last?.no ?? 0) + 1, lockedAt: now, salt, rows, previous: last?.code ?? null };
  return [...locks, { ...open, code: lockCode(open) }];
}

/** The number of the first lock that does not fit, or null when the whole chain holds. */
export function firstBroken(locks: Lock[]): number | null {
  let previous: string | null = null;
  for (const [i, l] of locks.entries()) {
    if (l.no !== i + 1 || l.previous !== previous || lockCode(l) !== l.code) return l.no;
    previous = l.code;
  }
  return null;
}

export const isSealed = (l: Lock, now: string) => daysBetween(l.lockedAt, now) < SEALED_DAYS;

export interface ScoredRow extends LockRow {
  /** Null until the first session after the lock. */
  result: Performance | null;
}

export const scoreRows = (l: Lock, prices: Record<string, DailyBar[]>): ScoredRow[] =>
  l.rows.map((r) => ({ ...r, result: measureCall(l.lockedAt, r.side, prices[r.ticker] ?? [], prices[r.index] ?? []) }));

export interface SetupRecord {
  setup: SetupId;
  /** Picks and the weeks they come from, then the average distance from the index in points. */
  picks: number;
  weeks: number;
  soFar: number | null;
  month: { avg: number | null; ahead: number; count: number };
  quarter: { avg: number | null; ahead: number; count: number };
}

const average = (v: number[]) => (v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null);

/** Every pick counts, including stocks we stopped following: those keep their last price. */
export function recordOf(id: SetupId, locks: { lock: Lock; rows: ScoredRow[] }[]): SetupRecord {
  const mine = locks.map(({ rows }) => rows.filter((r) => r.setup === id)).filter((rows) => rows.length > 0);
  const results = mine.flat().flatMap((r) => r.result ?? []);
  const after = (key: '1M' | '3M') => {
    const values = results.flatMap((r) => r.horizons[key]?.alphaPct ?? []);
    return { avg: average(values), ahead: values.filter((v) => v > 0).length, count: values.length };
  };
  return {
    setup: id,
    picks: mine.flat().length,
    weeks: mine.length,
    soFar: average(results.filter((r) => r.sessionsOpen >= MIN_SESSIONS_TO_SCORE).map((r) => r.alphaPct)),
    month: after('1M'),
    quarter: after('3M'),
  };
}
