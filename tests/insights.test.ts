import { describe, expect, it } from 'vitest';
import { agingCurve, callPath, lateBuyers, quantile, resultAfterDelay, spreadOf, type CallPath } from '@/engine/aging';
import type { FinancialHistory, ReportedPeriod } from '@/engine/financial-history';
import { withholdImplausibleFundamentals } from '@/engine/plausibility';
import { withReported, type ReportedFigures } from '@/engine/reported';
import { valuationBase } from '@/engine/valuation-base';
import { reviewYear, yearHeadline } from '@/engine/year-review';
import { compareWords, parseAuthors, sharedStocks, type AuthorSheet } from '@/lib/head-to-head';
import { digestHasNews } from '@/lib/digest';
import { noteEvent, toIcs } from '@/lib/ics';
import { alertPath, buildAlertsForUser, changeSinceNotes, noteKey, settledKeys } from '@/lib/inbox';
import { mapSectors, stepOf, type MapTile } from '@/lib/market-map';
import { completed, EMPTY_PORTFOLIO, type Note, type Portfolio } from '@/lib/portfolio';
import { changePct, thenAndNow, trailing } from '@/lib/progress';
import { measureHoldings } from '@/lib/results';
import { toRss } from '@/lib/rss';
import type { Call, Company, DailyBar, TrackRecord } from '@/lib/types';
import { assumptionsQuery, growthNeeded, parseAssumptions, project, startingPoint, type ValuationBase } from '@/lib/valuation';

const DAY = 86_400_000;
const dayAfter = (from: string, n: number) => new Date(Date.parse(`${from}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const bar = (date: string, close: number, adjClose = close, open = close): DailyBar =>
  ({ date, open, high: Math.max(open, close), low: Math.min(open, close), close, adjClose, volume: 1 }) as DailyBar;
const bars = (from: string, closes: number[]) => closes.map((c, i) => bar(dayAfter(from, i), c));

describe('results against the index', () => {
  const index = bars('2026-03-02', [100, 101, 102, 110]);

  it('puts the same dollars into the index on the day of each purchase', () => {
    const answer = measureHoldings(
      [
        { ticker: 'A', size: 0.5, costBasis: null, boughtOn: '2026-03-02' },
        { ticker: 'B', size: 0.5, costBasis: null, boughtOn: '2026-03-05' },
      ],
      { SPY: index, A: bars('2026-03-02', [10, 11, 12, 15]), B: bars('2026-03-02', [40, 40, 40, 40]) },
      'SPY'
    );
    const [a, b] = answer.holdings;
    expect([a.returnPct, a.indexPct]).toEqual([50, 10]);
    expect([b.returnPct, b.indexPct]).toEqual([0, 0]);
    // 5 and 20 went in, so B counts four times as much as A.
    expect(answer.total).toMatchObject({ cost: 25, value: 27.5, returnPct: 10, indexPct: 2 });
    expect(answer.mine[0]).toBe(0);
    expect(answer.mine.at(-1)).toBe(10);
  });

  it('uses the reader’s own cost, adds dividends, and is not fooled by a split', () => {
    const paidDividend = [bar('2026-03-02', 10, 9.5), bar('2026-03-05', 10, 10)];
    const split = [bar('2026-03-02', 100, 50), bar('2026-03-05', 60, 60)];
    const one = (list: DailyBar[], costBasis: number) =>
      measureHoldings([{ ticker: 'A', size: 1, costBasis, boughtOn: '2026-03-02' }], { SPY: index, A: list }, 'SPY').holdings[0];
    expect(one(paidDividend, 10).returnPct).toBe(5.3);
    // The broker already states the cost after the split.
    expect(one(split, 50).returnPct).toBe(20);
    expect([one(paidDividend, 10).unsure, one(split, 50).unsure]).toEqual([false, true]);
  });

  it('starts both sides on the first day it has when the purchase is older', () => {
    const answer = measureHoldings(
      [{ ticker: 'A', size: 1, costBasis: 2, boughtOn: '2020-01-01' }],
      { SPY: index, A: bars('2026-03-02', [10, 10, 10, 11]) },
      'SPY'
    );
    expect(answer.holdings[0]).toMatchObject({ late: true, from: '2026-03-02', returnPct: 10, indexPct: 10 });
  });

  it('leaves out what it cannot price', () => {
    const answer = measureHoldings(
      [
        { ticker: 'NONE', size: 0.5, costBasis: null, boughtOn: '2026-03-02' },
        { ticker: 'A', size: 0.5, costBasis: null, boughtOn: '2026-12-01' },
      ],
      { SPY: index, A: bars('2026-03-02', [10, 11]) },
      'SPY'
    );
    expect(answer).toMatchObject({ missing: ['NONE', 'A'], total: null, holdings: [] });
  });
});

describe('journal', () => {
  const note = (over: Partial<Note> = {}): Note => ({
    id: 'n1',
    ticker: 'LKQ',
    text: 'Margins recover',
    price: 40,
    reviewOn: '2026-12-29',
    outcome: null,
    createdAt: '2026-10-01T09:00:00Z',
    ...over,
  });
  const store = { calls: [], companies: [{ id: 'lkq', ticker: 'LKQ', slug: 'lkq', name: 'LKQ' } as unknown as Company] };
  const alerts = (n: Note, today: string) => buildAlertsForUser({ ...EMPTY_PORTFOLIO, notes: [n] }, [], store, new Date('2026-12-30'), { today });

  it('brings a note back on its day and keeps it there until it is reviewed', () => {
    expect(alerts(note(), '2026-12-28')).toEqual([]);
    expect(alerts(note(), '2026-12-29')).toHaveLength(1);
    expect(alerts(note(), '2027-02-01')).toHaveLength(1);
    expect(alerts(note({ reviewOn: null }), '2027-02-01')).toEqual([]);
  });

  it('does not send a weekly email just because a note is overdue', () => {
    expect(digestHasNews({ events: [] } as never, alerts(note(), '2027-02-01'))).toBe(false);
  });

  it('opens the journal, not the stock', () => {
    const [item] = alerts(note(), '2026-12-29');
    expect(alertPath(item)).toBe('/portfolio/journal');
    expect(item.detail).toContain('Margins recover');
    // The browser never sends the words, so the inbox has to manage without them.
    expect(alerts(note({ text: '' }), '2026-12-29')[0].detail).toContain('Oct 1, 2026');
  });

  it('reminds again after a new day is picked, and forgets the old reminder', () => {
    const later = note({ reviewOn: '2027-03-29' });
    expect(noteKey(later)).not.toBe(noteKey(note()));
    expect(settledKeys({ ...EMPTY_PORTFOLIO, notes: [later] }, store, [noteKey(note()), 'call:x'])).toEqual([noteKey(note())]);
  });

  it('measures the price since the note, across a split', () => {
    const plain = { LKQ: [bar('2026-10-01', 40), bar('2026-12-30', 44)] };
    const split = { LKQ: [bar('2026-10-01', 40, 20), bar('2026-12-30', 22, 22)] };
    expect(changeSinceNotes([note()], plain)).toEqual({ n1: 10 });
    expect(changeSinceNotes([note()], split)).toEqual({ n1: 10 });
    expect(changeSinceNotes([note({ price: null })], plain)).toEqual({});
  });

  it('goes into the calendar as a plain day', () => {
    const ics = toIcs([noteEvent(note(), 'LKQ')], new Date('2026-12-01T00:00:00Z'));
    expect(ics).toContain('DTSTART;VALUE=DATE:20261229');
    expect(ics).not.toContain('estimated');
  });
});

describe('how calls age', () => {
  const path = (stock: number[], direction: CallPath['direction'] = 'long'): CallPath => ({
    id: String(stock.length),
    direction,
    stock,
    index: stock.map(() => 1),
  });

  it('measures a late buyer from the day they buy', () => {
    const p = path([1, 1.5, 1.5, 1.8]);
    expect(resultAfterDelay(p, 0, 1)).toBeCloseTo(50);
    expect(resultAfterDelay(p, 1, 2)).toBeCloseTo(20);
    expect(resultAfterDelay({ ...p, direction: 'short' }, 1, 2)).toBeCloseTo(-20);
    expect(resultAfterDelay(p, 2, 2)).toBeNull();
  });

  it('keeps the same calls on the whole curve', () => {
    const curve = agingCurve([path([1, 1.1, 1.2]), path([1, 0.9])], 2)!;
    expect(curve).toMatchObject({ calls: 1, average: [0, 10, 20] });
    expect(agingCurve([path([1, 2])], 5)).toBeNull();
  });

  it('counts the calls behind every delay', () => {
    const late = lateBuyers([path([1, 1, 1.1, 1.1]), path([1, 1.2])], [0, 2], 1);
    expect(late.map((d) => [d.delay, d.calls])).toEqual([[0, 2], [2, 1]]);
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(spreadOf([])).toBeNull();
  });

  it('starts at the open a call is scored from', () => {
    const call = { id: 'c', direction: 'long', entryDate: '2026-03-03' } as Call;
    const p = callPath(call, [bar('2026-03-02', 9), bar('2026-03-03', 12, 12, 10)], bars('2026-03-02', [100, 100]))!;
    expect(p.stock).toEqual([1, 1.2]);
    expect(callPath({ ...call, entryDate: null } as Call, [], [])).toBeNull();
  });
});

describe('year in review', () => {
  const flat = Array.from({ length: 60 }, (_, i) => bar(dayAfter('2026-11-20', i), 100));
  const rising = flat.map((b, i) => bar(b.date, 100 + i));
  const call = (over: Partial<Call> = {}) =>
    ({
      id: 'c1',
      ticker: 'A',
      direction: 'long',
      authorId: 'x',
      authorSlug: 'x',
      authorFirm: 'X',
      sector: 'Energy',
      sectorSlug: 'energy',
      health: 'intact',
      benchmarkTicker: 'SPY',
      publishedAt: '2026-11-24T00:00:00Z',
      ...over,
    }) as Call;

  it('stops at December 31, whatever happens later', () => {
    const review = (last: number) =>
      reviewYear({ calls: [call()], dailyPrices: { SPY: flat.slice(0, last), A: rising.slice(0, last) } } as never, 2026)!;
    const later = review(60);
    const onTheDay = review(flat.findIndex((b) => b.date === '2026-12-31') + 1);
    expect(later.averagePct).toBe(onTheDay.averagePct);
    expect(later).toMatchObject({ finished: true, until: '2026-12-31' });
    expect(yearHeadline(later)).toMatch(/^The average call finished .* ahead of the index$/);
  });

  it('counts a call it cannot score yet, without a result', () => {
    const fresh = reviewYear({ calls: [call({ publishedAt: '2026-12-31T00:00:00Z' })], dailyPrices: { SPY: flat, A: rising } } as never, 2026)!;
    expect(fresh).toMatchObject({ calls: 1, scored: 0, averagePct: null });
    expect(reviewYear({ calls: [call()], dailyPrices: {} } as never, 2025)).toBeNull();
  });
});

describe('market map', () => {
  const tile = (ticker: string, call: number | null, over: Partial<MapTile> = {}): MapTile => ({
    ticker,
    slug: ticker,
    name: ticker,
    sector: 'Energy',
    sectorSlug: 'energy',
    long: true,
    short: false,
    values: { call, day: null, month: null, half: null, signal: null },
    ...over,
  });

  it('splits values into five steps', () => {
    expect([-10, -2.1, -2, 2, 2.1, 10].map((v) => stepOf('call', v))).toEqual([1, 2, 3, 3, 4, 5]);
  });

  it('puts unknown values last and leaves them out of the middle', () => {
    const [energy] = mapSectors([tile('A', null), tile('B', -5), tile('C', 9)], 'call', 'all');
    expect(energy.tiles.map((t) => t.ticker)).toEqual(['C', 'B', 'A']);
    expect(energy.middle).toBe(2);
    expect(mapSectors([tile('A', 1)], 'call', 'short')).toEqual([]);
  });
});

describe('authors side by side', () => {
  const sheet = (slug: string, avg: number | null, range: [number, number], stocks: AuthorSheet['stocks'] = {}) =>
    ({
      slug,
      firm: slug.toUpperCase(),
      stocks,
      record: { avgAlphaPct: avg, scoredCalls: 8, hitRateLowPct: range[0], hitRateHighPct: range[1] } as TrackRecord,
    }) as AuthorSheet;

  it('calls a small lead luck until the ranges part', () => {
    expect(compareWords([sheet('a', 5, [30, 80]), sheet('b', 1, [20, 70])])).toContain('can still be luck');
    expect(compareWords([sheet('a', 5, [71, 90]), sheet('b', 1, [20, 70])])).toBe('A is ahead by 4 points a call.');
    expect(compareWords([sheet('a', 5, [30, 80]), sheet('b', null, [0, 0])])).toBeNull();
  });

  it('reads the address without repeats or strangers', () => {
    const all = ['a', 'b', 'c', 'd'].map((s) => sheet(s, 1, [0, 1]));
    expect(parseAuthors('B,b,nobody,a,c,d', all).map((s) => s.slug)).toEqual(['b', 'a', 'c']);
    expect(parseAuthors(null, all)).toEqual([]);
  });

  it('lists the stocks they share, with both sides', () => {
    const shared = sharedStocks([sheet('a', 1, [0, 1], { X: 'long', Y: 'long' }), sheet('b', 1, [0, 1], { X: 'short' })]);
    expect(shared).toEqual([{ ticker: 'X', sides: [{ firm: 'A', side: 'long' }, { firm: 'B', side: 'short' }] }]);
  });
});

describe('what has to be true', () => {
  const base: ValuationBase = {
    ticker: 'X',
    slug: 'x',
    name: 'X',
    price: 50,
    marketCapUsdM: 1000,
    revenueUsdM: 500,
    growthPct: 12.3,
    netMarginPct: 10,
    startMarginPct: 10,
    marginFrom: 'filed',
    financial: false,
    shareChangePct: 2,
    peRatio: 20,
  };

  it('asks for exactly the growth that gives the wanted return', () => {
    const start = startingPoint(base);
    const growth = growthNeeded(base, start);
    expect(project(base, { ...start, growth }).yearlyPct).toBeCloseTo(start.want, 0);
  });

  it('keeps only what the reader changed in the address, and survives a bad one', () => {
    const start = startingPoint(base);
    expect(assumptionsQuery('x', start, start)).toBe('stock=x');
    const mine = { ...start, growth: 20, years: 3 };
    expect(parseAssumptions(new URLSearchParams(assumptionsQuery('x', mine, start)), start)).toEqual(mine);
    expect(parseAssumptions(new URLSearchParams('g=abc&y=999&m='), start)).toEqual({ ...start, years: 10 });
  });

  it('does not project a merger’s share count or a one-off profit', () => {
    expect(startingPoint({ ...base, shareChangePct: 80 }).dilution).toBe(0);
    const company = {
      ticker: 'X', slug: 'x', name: 'X', currentPrice: 10, marketCapUsdM: 1000, ttmRevenueUsdM: 400,
      revenueGrowthYoyPct: 5, operatingMarginPct: 10, peRatio: 4, sectorSlug: 'energy', industry: 'Oil',
    } as Company;
    expect(valuationBase(company, history(4, { revenueUsdM: 100, netIncomeUsdM: 70 }))).toMatchObject({ marginFrom: 'operating', startMarginPct: 7.9 });
  });
});

function history(count: number, over: Partial<ReportedPeriod> = {}): FinancialHistory {
  const ends = ['2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'].slice(-count);
  return {
    basis: 'quarter',
    periods: ends.map((end, i) => ({
      end,
      filed: dayAfter(end, 35),
      revenueUsdM: 100 + i * 10,
      operatingIncomeUsdM: 10,
      netIncomeUsdM: 8,
      fcfUsdM: 5,
      dilutedSharesM: 20,
      cashUsdM: 50,
      ...over,
    })),
  };
}

describe('numbers over time', () => {
  it('adds four quarters, or nothing when one is missing', () => {
    expect(trailing(history(5), 4, 'revenueUsdM')).toBe(110 + 120 + 130 + 140);
    expect(trailing(history(3), 2, 'revenueUsdM')).toBeNull();
    const gap = history(5);
    gap.periods[2] = { ...gap.periods[2], revenueUsdM: null };
    expect(trailing(gap, 4, 'revenueUsdM')).toBeNull();
  });

  it('only uses what was filed by the day of the call', () => {
    const since = thenAndNow(history(5), '2026-05-10')!;
    expect(since.then.end).toBe('2026-03-31');
    expect(since.now.end).toBe('2026-09-30');
    expect(since.reportsSince).toBe(2);
    expect(thenAndNow(history(5), '2025-01-01')).toBeNull();
  });

  it('gives no percentage where one would mislead', () => {
    expect(changePct(5, -2)).toBeNull();
    expect(changePct(-5, 2)).toBeNull();
    expect(changePct(3, 2)).toBe(50);
  });
});

describe('figures from the filings', () => {
  const company = {
    ticker: 'X', name: 'X', sector: 'Energy', sectorSlug: 'energy', industry: 'Oil', currentPrice: 20,
    peRatio: 99, secHighlights: [], reports: [],
  } as unknown as Company;
  const reported = {
    issuer: null,
    figures: {
      revenueUsdM: 1000, revenueGrowthYoyPct: 8, grossMarginPct: 40, operatingMarginPct: 12, operatingIncomeUsdM: 120,
      netIncomeUsdM: 100, ebitdaUsdM: 150, fcfUsdM: 80, cashUsdM: 50, totalDebtUsdM: 100, equityUsdM: 500,
      dilutedShares: 100_000_000, sharesChangeYoyPct: 1,
    },
    filings: { secHighlights: [], reports: [] },
    history: null,
  } as unknown as ReportedFigures;

  it('works ratios out from today’s price, so they cannot disagree with it', () => {
    expect(withReported(company, reported).peRatio).toBe(20);
    expect(withReported({ ...company, currentPrice: 40 }, reported).peRatio).toBe(40);
    expect(withReported(company, undefined)).toBe(company);
  });

  it('withholds a P/E that rests on a one-off profit', () => {
    const pe = (over: Partial<Company>) =>
      withholdImplausibleFundamentals({
        ...company, marketCapUsdM: 1000, ttmRevenueUsdM: 500, ttmEbitdaUsdM: 50, operatingMarginPct: 8, peRatio: 20, ...over,
      } as Company).peRatio;
    expect(pe({})).toBe(20);
    expect(pe({ operatingMarginPct: -30 })).toBeNull();
    expect(pe({ ttmRevenueUsdM: 40, ttmEbitdaUsdM: null })).toBeNull();
  });
});

describe('feeds', () => {
  it('escapes what authors write and drops characters XML forbids', () => {
    const xml = toRss({
      title: 'A & B', description: '', path: '/', self: '/feed.xml', updatedAt: '2026-12-30T00:00:00Z',
      items: [{ id: 'x', title: '<b>"Buy"</b>\u0008', detail: "it's", url: 'https://x.test/?a=1&b=2', date: null }],
    });
    expect(xml).toContain('<title>&lt;b&gt;&quot;Buy&quot;&lt;/b&gt;</title>');
    expect(xml).toContain('<link>https://x.test/?a=1&amp;b=2</link>');
    expect(xml).not.toContain('pubDate');
  });
});

describe('saving from a tab that is out of date', () => {
  const held = { ticker: 'LKQ', shares: 1, costBasis: null, boughtOn: '2026-10-02', note: '', addedAt: '2026-10-02' };
  const saved: Portfolio = { ...EMPTY_PORTFOLIO, positions: [held], feedKey: 'new-key' };

  it('cannot bring back a private link that was replaced or switched off', () => {
    expect(completed({ ...saved, feedKey: 'old-key' }, saved)).toMatchObject({ feedKey: 'new-key' });
    expect(completed({ ...saved, feedKey: 'old-key' }, { ...saved, feedKey: null })).toMatchObject({ feedKey: null });
  });

  it('keeps purchase dates it does not know about, and still lets a reader clear one', () => {
    const old: Partial<typeof held> = { ...held };
    delete old.boughtOn;
    expect(completed({ positions: [old] }, saved)).toMatchObject({ positions: [held] });
    expect(completed({ positions: [{ ...held, boughtOn: null }] }, saved)).toMatchObject({ positions: [{ boughtOn: null }] });
  });
});
