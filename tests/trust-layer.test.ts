import { getOlder } from '@/lib/older';
import { describe, expect, it } from 'vitest';
import { classifyPost } from '@/engine/call-classifier';
import { findEntry } from '@/engine/calls';
import { enrichStore } from '@/engine/enrich';
import { computeSignal } from '@/engine/signal-score';
import { DEFAULT_RULES, simulate } from '@/engine/simulator';
import { computeTrackRecord, wilsonInterval } from '@/engine/track-record';
import { getLiveStore, loadEngineStore } from '@/lib/repository';
import { gradeUserThesis } from '@/lib/portfolio';
import type { Call, Company, DailyBar } from '@/lib/types';

const bar = (date: string, open: number, close = open): DailyBar => ({
  date,
  open,
  high: Math.max(open, close),
  low: Math.min(open, close),
  close,
  adjClose: close,
  volume: 1000,
});

const days = (n: number, start = '2026-06-01') =>
  Array.from({ length: n }, (_, i) => new Date(Date.parse(start) + i * 86_400_000).toISOString().slice(0, 10));

function call(over: Partial<Call>): Call {
  return {
    id: 'c1',
    companyId: 'co',
    companySlug: 'abc',
    companyName: 'ABC',
    ticker: 'ABC',
    sector: 'Industrials',
    sectorSlug: 'industrials',
    authorId: 'a1',
    authorSlug: 'a1',
    authorFirm: 'A1',
    direction: 'long',
    basis: 'stated',
    headline: 'ABC',
    sourceUrl: 'https://example.com',
    isPaywalledSource: false,
    publishedAt: '2026-05-31T12:00:00Z',
    followUpCount: 0,
    pitchIds: ['p1'],
    status: 'scored',
    entryDate: '2026-06-01',
    entryPrice: 100,
    lastDate: '2026-06-10',
    lastPrice: 110,
    sessionsOpen: 10,
    benchmarkTicker: 'SPY',
    returnPct: 10,
    benchmarkPct: 0,
    alphaPct: 10,
    bestPct: 10,
    worstPct: 0,
    horizons: {},
    priceVsEntryPct: 10,
    targetPrice: null,
    targets: [],
    exits: [],
    health: 'intact',
    ...over,
  };
}

describe('post classification', () => {
  const base = { ticker: 'ABC', companyName: 'Abacus Foods', excerpt: '', feedStance: 'long' as const, requiresExplicitCue: false };

  it('does not score a link roundup as a call', () => {
    const r = classifyPost({ ...base, title: 'Weekend reading: $ABC, $DEF, $GHI and $JKL' });
    expect(r.kind).toBe('coverage');
    expect(r.direction).toBeNull();
  });

  it('reads an explicit short even when the feed is normally long', () => {
    expect(classifyPost({ ...base, title: 'Why we are short Abacus Foods ($ABC)' })).toMatchObject({
      kind: 'call',
      direction: 'short',
      basis: 'stated',
    });
  });

  it('does not credit an author with a side when the headline covers two stocks or several topics', () => {
    expect(classifyPost({ ...base, title: 'Tablets ($ABC $XYZ): starter orders are the bigger warning sign' }).kind).toBe('coverage');
    expect(classifyPost({ ...base, title: 'Theaters; the Abacus Foods deal; Is Acme cheap?' }).kind).toBe('coverage');
    expect(classifyPost({ ...base, title: 'Why I am buying Abacus Foods ($ABC) over $XYZ' }).direction).toBe('long');
  });

  it('reads "short" as a side only in the headline', () => {
    expect(classifyPost({ ...base, title: 'Abacus Foods (ABC)', excerpt: 'Short note on Abacus before the holidays.' }).direction).toBe('long');
    expect(classifyPost({ ...base, title: 'Short Abacus Foods (ABC)' }).direction).toBe('short');
  });
});

describe('verified entries', () => {
  it('enters at the next session after publication', () => {
    const d = days(5);
    const bars = d.map((x, i) => bar(x, 100 + i));
    expect(findEntry(`${d[1]}T15:00:00Z`, bars, bars)?.date).toBe(d[2]);
  });

  it('refuses to invent an entry when history starts after publication', () => {
    const bars = days(5).map((x) => bar(x, 100));
    expect(findEntry('2026-01-05T00:00:00Z', bars, bars)).toBeNull();
  });
});

describe('track records', () => {
  it('ranks a proven record above one lucky call', () => {
    const lucky = computeTrackRecord('a1', [call({ alphaPct: 40 })], []);
    const proven = computeTrackRecord(
      'a1',
      Array.from({ length: 15 }, (_, i) => call({ id: `c${i}`, alphaPct: 15 })),
      []
    );
    expect(proven.skillScore!).toBeGreaterThan(lucky.skillScore!);
    expect(lucky.tier).toBe('insufficient');
  });

  it('shows wide uncertainty on small samples', () => {
    const { low, high } = wilsonInterval(3, 3)!;
    expect(low).toBeLessThan(0.6);
    expect(high).toBeGreaterThan(0.95);
  });
});

describe('simulator', () => {
  const d = days(10);
  const flat = d.map((x) => bar(x, 100));
  const rising = d.map((x, i) => bar(x, 100 + i * 2));

  it('profits on a short when the price falls, after costs', () => {
    const falling = d.map((x, i) => bar(x, 100 - i * 2));
    const r = simulate([call({ direction: 'short' })], { ABC: falling, SPY: flat }, { ...DEFAULT_RULES, direction: 'both' });
    expect(r.trades[0].returnPct).toBeCloseTo(17.9, 1);
    expect(r.summary?.benchmarkPct).toBe(0);
  });

  it('skips a dip order that never fills instead of pretending it did', () => {
    const r = simulate([call({})], { ABC: rising, SPY: flat }, { ...DEFAULT_RULES, dipPct: 10 });
    expect(r.summary).toBeNull();
    expect(r.skipped).toBe(1);
  });

  it('exits at the close that breaches the stop, not at the stop price', () => {
    const crash = d.map((x, i) => bar(x, i < 3 ? 100 : 60));
    const r = simulate([call({})], { ABC: crash, SPY: flat }, { ...DEFAULT_RULES, stopPct: 15 });
    expect(r.trades[0]).toMatchObject({ exit: 'stop', exitDate: d[3], returnPct: -40.2 });
  });

  it('ends the curve where the summary says it does', () => {
    const r = simulate([call({})], { ABC: rising, SPY: flat }, DEFAULT_RULES);
    expect(r.curve.at(-1)!.strategyPct).toBeCloseTo(r.summary!.returnPct, 0);
  });
});

describe('signal: independent agreement', () => {
  const agreement = (calls: Call[]) =>
    computeSignal({
      company: { insiderTrades: [] } as unknown as Company,
      calls,
      claims: [],
      records: new Map(),
      asOf: '2026-12-30',
    }).pillars.find((p) => p.key === 'agreement')!;

  it('is neutral for a lone author, however often they repeat the call', () => {
    expect(agreement([call({})]).score).toBe(50);
    expect(agreement([call({}), call({ id: 'c2' })]).score).toBe(50);
  });

  it('rises with a second author and falls when one disagrees', () => {
    const second = { id: 'c2', authorId: 'a2' };
    expect(agreement([call({}), call(second)])).toMatchObject({ score: 68, detail: '2 authors long, none against' });
    expect(agreement([call({}), call({ ...second, direction: 'short' })]).score).toBeLessThan(50);
  });
});

describe('reader-defined checks', () => {
  it('says there is no data rather than failing a check it cannot grade', () => {
    const t = { metric: 'peRatio', operator: '<=', target: 20 } as const;
    expect(gradeUserThesis(t, null).status).toBe('no_data');
    expect(gradeUserThesis(t, { peRatio: 25 } as never).status).toBe('fails');
  });
});

describe('published snapshot', () => {
  const store = getLiveStore();

  it('is deterministic and leaves the raw snapshot untouched', () => {
    const raw = loadEngineStore();
    const before = JSON.stringify(raw.pitches.slice(0, 20));
    const again = enrichStore(raw, getOlder());
    expect(again.calls).toEqual(store.calls);
    expect(JSON.stringify(raw.pitches.slice(0, 20))).toBe(before);
  });

  it('counts each author, company and direction once', () => {
    const keys = store.calls.map((c) => `${c.authorId}|${c.ticker}|${c.direction}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('never enters on or before the publication date', () => {
    for (const c of store.calls) if (c.entryDate) expect(c.entryDate > c.publishedAt.slice(0, 10)).toBe(true);
  });

  it('never scores a call that has no verified entry', () => {
    for (const c of store.calls) if (c.entryPrice === null) expect(c.alphaPct).toBeNull();
  });

  it('never publishes an unreviewed post', () => {
    const pending = new Set(store.pitches.filter((p) => p.status !== 'published').map((p) => p.id));
    for (const c of store.calls) for (const id of c.pitchIds) expect(pending.has(id)).toBe(false);
  });

  it('never cites an 8-K as the source of a reported metric', () => {
    for (const cl of store.claims) {
      if (cl.latestObservedValue === null || !cl.latestFilingUrl) continue;
      const co = store.companyById.get(cl.companyId)!;
      const filing = co.secHighlights.find((h) => h.url === cl.latestFilingUrl);
      if (filing) expect(filing.filingType).toMatch(/10-[QK]|[24]0-F/);
    }
  });
});
