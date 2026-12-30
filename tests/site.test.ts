import { describe, expect, it } from 'vitest';
import { REVIEWED_POSTS } from '@/data/editorial-overrides';
import type { FeedEvent } from '@/engine/events';
import { DEFAULT_RULES } from '@/engine/simulator';
import { describeStyles } from '@/lib/format';
import { parseHoldings } from '@/lib/holdings';
import { getAllPitches, getLiveStore } from '@/lib/repository';
import { freeCutoff, visibleEvents } from '@/lib/signals';
import { isPreset, parseRules, toQuery } from '@/lib/simulator-rules';

describe('pasting holdings', () => {
  it('reads a loose list of tickers', () => {
    expect(parseHoldings('tpb, $MELI  RBLX;tpb').map((h) => h.ticker)).toEqual(['TPB', 'MELI', 'RBLX']);
  });

  it('reads broker rows with thousands separators and skips the header', () => {
    expect(parseHoldings('Symbol,Shares,Avg cost\nMELI,2,"1,950.00"\nBRK.B 1,200 $48.10')).toEqual([
      { ticker: 'MELI', shares: 2, costBasis: 1950 },
      { ticker: 'BRK.B', shares: 1200, costBasis: 48.1 },
    ]);
  });

  it('takes one ticker from a row that also has the company name', () => {
    expect(parseHoldings('TPB Turning Point Brands 40 51.20')).toEqual([{ ticker: 'TPB', shares: 40, costBasis: 51.2 }]);
  });

  it('finds nothing in numbers alone', () => {
    expect(parseHoldings('12 40\n$5')).toEqual([]);
  });
});

describe('simulator links', () => {
  it('round-trips rules and leaves defaults out', () => {
    const rules = { ...DEFAULT_RULES, direction: 'both' as const, authorSlug: 'the-bear-cave', dipPct: 10, stopPct: 25 };
    expect(parseRules(Object.fromEntries(new URLSearchParams(toQuery(rules))))).toEqual(rules);
    expect(toQuery(DEFAULT_RULES)).toBe('');
  });

  it('falls back to the defaults for values that are not on offer', () => {
    expect(parseRules({ side: 'sideways', hold: '7', dip: '99', stop: 'x' })).toEqual(DEFAULT_RULES);
  });

  it('only treats the ready-made tests as free', () => {
    expect(isPreset(parseRules({ dip: '10' }))).toBe(true);
    expect(isPreset(parseRules({ dip: '10', stop: '15' }))).toBe(false);
  });
});

describe('free signal delay', () => {
  const event = (type: FeedEvent['type'], date: string) => ({ type, date }) as FeedEvent;
  const cutoff = freeCutoff('2026-12-29T14:47:00Z');
  const events = [event('new_call', '2026-12-29'), event('insider_buying', '2026-12-23'), event('insider_buying', '2026-12-22')];

  it('shows new calls at once and holds back derived signals for a week', () => {
    expect(cutoff).toBe('2026-12-22');
    expect(visibleEvents(events, false, cutoff)).toEqual([events[0], events[2]]);
  });

  it('shows members everything', () => {
    expect(visibleEvents(events, true, cutoff)).toHaveLength(3);
  });
});

it('describes writing styles in words', () => {
  expect(describeStyles(['deep-value', 'microcaps', 'compounders'])).toBe('Deep value, small companies');
});

it('shows approved posts and hides rejected ones, whatever the automatic match said', () => {
  const shown = new Set(getAllPitches().map((p) => p.id));
  for (const p of getLiveStore().pitches.filter((p) => p.id in REVIEWED_POSTS)) {
    expect(shown.has(p.id), p.title).toBe(p.status === 'published');
    expect(p.status, p.title).toBe(REVIEWED_POSTS[p.id]);
  }
});
