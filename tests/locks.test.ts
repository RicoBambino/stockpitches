import { describe, expect, it } from 'vitest';
import { addLock, firstBroken, isLockDue, isSealed, lockRows, recordOf, scoreRows, type LockRow } from '@/engine/locks';
import type { Setup, SetupRow } from '@/engine/setups';
import { buildDigest, renderDigest } from '@/lib/digest';
import { getLocks } from '@/lib/locks';
import { getLiveStore } from '@/lib/repository';
import type { DailyBar } from '@/lib/types';

const row = (ticker: string, side: LockRow['side'] = 'long', setup: LockRow['setup'] = 'working'): LockRow => ({
  setup,
  ticker,
  side,
  index: 'SPY',
  close: 10,
});
const chain = () => addLock(addLock([], [row('AAA')], '2026-01-03T12:00:00Z', 's1'), [row('BBB')], '2026-01-10T12:00:00Z', 's2');
const bars = (from: string, n: number, price: (i: number) => number): DailyBar[] =>
  Array.from({ length: n }, (_, i) => {
    const p = price(i);
    return {
      date: new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10),
      open: p,
      high: p,
      low: p,
      close: p,
      adjClose: p,
      volume: 1,
    };
  });

describe('the locked record of our own screens', () => {
  it('fits together, and stops fitting when an old week is touched', () => {
    expect(firstBroken(chain())).toBeNull();
    const edited = chain();
    edited[0] = { ...edited[0], rows: [row('ZZZ')] };
    expect(firstBroken(edited)).toBe(1);
  });

  it('notices a week that was taken out or written again', () => {
    expect(firstBroken(chain().slice(1))).toBe(2);
    const [first, second] = chain();
    const [again] = addLock([], [row('ZZZ')], first.lockedAt, 's1');
    expect(firstBroken([again, second])).toBe(2);
  });

  it('is due at the weekend, or when a weekend was missed', () => {
    const last = chain()[0];
    expect(isLockDue(undefined, '2026-01-07T00:00:00Z')).toBe(true);
    expect(isLockDue(last, '2026-01-04T00:00:00Z')).toBe(false);
    expect(isLockDue(last, '2026-01-09T12:00:00Z')).toBe(false);
    expect(isLockDue(last, '2026-01-10T06:00:00Z')).toBe(true);
    expect(isLockDue(last, '2026-01-12T12:00:00Z')).toBe(true);
  });

  it('leaves out stocks with calls on both sides and counts a stock once per screen', () => {
    const r = (ticker: string, direction: SetupRow['direction']) => ({ ticker, direction }) as SetupRow;
    const setups = [{ id: 'working', rows: [r('AAA', 'long'), r('AAA', 'long'), r('BBB', 'mixed')] }] as unknown as Setup[];
    expect(lockRows(setups, () => ({ index: 'SPY', close: 1 })).map((x) => x.ticker)).toEqual(['AAA']);
  });

  it('scores from the next opening price against the index', () => {
    const [lock] = addLock([], [row('AAA'), row('BBB', 'short'), row('GONE')], '2026-01-03T12:00:00Z', 's');
    const prices = {
      SPY: bars('2026-01-01', 40, () => 100),
      AAA: bars('2026-01-01', 40, (i) => (i < 4 ? 10 : 11)),
      BBB: bars('2026-01-01', 40, (i) => (i < 4 ? 10 : 11)),
    };
    const rows = scoreRows(lock, prices);
    expect(rows[0].result!.entryDate).toBe('2026-01-04');
    expect(rows.map((r) => r.result?.alphaPct ?? null)).toEqual([10, -10, null]);
    const record = recordOf('working', [{ lock, rows }]);
    expect(record).toMatchObject({ picks: 3, weeks: 1, soFar: 0, month: { avg: 0, ahead: 1, count: 2 }, quarter: { avg: null } });
  });

  it('opens a list after four weeks', () => {
    expect(isSealed(chain()[0], '2026-01-30T00:00:00Z')).toBe(true);
    expect(isSealed(chain()[0], '2026-02-01T00:00:00Z')).toBe(false);
  });

  it('ships a record that fits, with stocks we know', () => {
    const known = new Set(getLiveStore().companies.map((c) => c.ticker));
    expect(getLocks().length).toBeGreaterThan(0);
    expect(firstBroken(getLocks())).toBeNull();
    expect(getLocks()[0].rows.every((r) => known.has(r.ticker))).toBe(true);
  });

  it('sends the code with the weekly email', () => {
    const mail = renderDigest(buildDigest([], [], new Date('2026-01-11T15:00:00Z')), {
      unsubscribeUrl: 'https://example.com/u',
      postalAddress: '1 Main St',
      lock: chain()[1],
    });
    expect(mail.html).toContain(chain()[1].code);
    expect(mail.text).toContain(chain()[1].code);
  });
});
