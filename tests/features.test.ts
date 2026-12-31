import { describe, expect, it } from 'vitest';
import { freeLimitError } from '@/app/api/portfolio/limits';
import { addSessions, buildCalendar, estimateNextReport, type CalendarItem } from '@/engine/calendar';
import { runCheckup } from '@/lib/checkup';
import { MAX_COMPARED, parseCompared, strongest } from '@/lib/compare';
import { parseBrokerCsv } from '@/lib/holdings';
import { calendarEvent, toIcs } from '@/lib/ics';
import { buildAlertsForUser, priceKey, reachedPriceAlerts, screenKey, settledKeys } from '@/lib/inbox';
import { loggedLate, scoreOwnCall } from '@/lib/own-calls';
import {
  EMPTY_PORTFOLIO,
  PortfolioSchema,
  type CoverageCard,
  type OwnCall,
  type Portfolio,
  type PriceAlert,
  type SavedScreen,
} from '@/lib/portfolio';
import { getCalendar, getCalls, getCallById, getCoverageCards, getDailyBars, getLiveStore } from '@/lib/repository';
import { matchesFilter, newScreenMatches, parseScreen, READY_SCREENS, runScreen, screenQuery } from '@/lib/screener';
import { searchEntries, looksLikeTicker, SITE_PAGES, type SearchEntry } from '@/lib/search';
import { chartRange, compareSeries, mixSeries } from '@/lib/series';
import { verdict } from '@/lib/receipt';
import type { DailyBar } from '@/lib/types';

const bar = (date: string, close: number, adjClose = close): DailyBar => ({
  date,
  open: close,
  high: close,
  low: close,
  close,
  adjClose,
  volume: 1,
});

const card = (ticker: string, over: Partial<CoverageCard> = {}): CoverageCard => ({
  ticker,
  slug: ticker.toLowerCase(),
  name: `${ticker} Inc.`,
  sector: 'Technology',
  sectorSlug: 'technology',
  marketCapUsdM: 2000,
  currentPrice: 10,
  priceChange1dPct: 0,
  signal: 50,
  insiderBuyUsd: 0,
  insiderBuyers: 0,
  nextReport: null,
  dividend: null,
  calls: [],
  revenueGrowthYoyPct: null,
  operatingMarginPct: null,
  fcfYieldPct: null,
  roicPct: null,
  netDebtEbitda: null,
  peRatio: null,
  evEbitda: null,
  ...over,
});

const call = (over: Partial<CoverageCard['calls'][number]> = {}): CoverageCard['calls'][number] => ({
  id: 'c1',
  direction: 'long',
  authorFirm: 'Author',
  authorSlug: 'author',
  publishedAt: '2026-10-01',
  entryPrice: 10,
  alphaPct: 0,
  returnPct: 0,
  health: 'intact',
  ...over,
});

const portfolio = (over: Partial<Portfolio> = {}): Portfolio => ({ ...EMPTY_PORTFOLIO, ...over });
const position = (ticker: string, shares: number | null = null) => ({ ticker, shares, costBasis: null, boughtOn: null, note: '', addedAt: '2026-12-01' });

describe('saved portfolio', () => {
  it('still opens a copy saved before alerts, calls and screens existed', () => {
    const old = { positions: [position('TPB')], theses: [], follows: ['a'] };
    expect(PortfolioSchema.parse(old)).toEqual({ ...old, priceAlerts: [], calls: [], screens: [], notes: [], feedKey: null, read: [], cases: [], marketInsiders: false });
  });

  it('limits every list the same way', () => {
    const alerts = Array(4).fill({}) as PriceAlert[];
    expect(freeLimitError(portfolio({ priceAlerts: alerts }), portfolio())).toMatch(/3 price alerts/);
    expect(freeLimitError(portfolio({ priceAlerts: alerts }), portfolio({ priceAlerts: alerts }))).toBeNull();
  });
});

describe('search', () => {
  const entries: SearchEntry[] = [
    { kind: 'stock', href: '/stocks/on', code: 'ON', name: 'ON Semiconductor', note: 'Technology, 1 call' },
    { kind: 'stock', href: '/stocks/onon', code: 'ONON', name: 'On Holding', note: 'Consumer, 2 calls' },
    { kind: 'author', href: '/authors/on', name: 'Onward Letters', note: '3 scored calls' },
    { kind: 'stock', href: '/stocks/meli', code: 'MELI', name: 'MercadoLibre', note: 'Consumer, 1 call' },
    ...SITE_PAGES,
  ];

  it('puts an exact ticker first, then tickers and names that start the same way', () => {
    expect(searchEntries(entries, 'on').map((e) => e.href).slice(0, 3)).toEqual(['/stocks/on', '/stocks/onon', '/authors/on']);
    expect(searchEntries(entries, '$meli')[0].code).toBe('MELI');
  });

  it('finds words inside a name and pages, and nothing for an empty box', () => {
    expect(searchEntries(entries, 'semi')[0].code).toBe('ON');
    expect(searchEntries(entries, 'screener')[0].href).toBe('/screener');
    expect(searchEntries(entries, '  ')).toEqual([]);
  });

  it('knows what could be a ticker', () => {
    expect(['NVDA', 'brk.b', '$f'].every(looksLikeTicker)).toBe(true);
    expect(['two words', '123', 'toolongname'].some(looksLikeTicker)).toBe(false);
  });
});

describe('broker files', () => {
  it('skips the titles, cash, options, shorts and totals around the table', () => {
    const csv = [
      '"Positions for account ...123 as of 12/30/2026"',
      '',
      '"Symbol","Description","Quantity","Price","Cost Basis Total"',
      '"TPB","TURNING POINT BRANDS","1,000","$54.95","$40,000.00"',
      '"BRK/B","BERKSHIRE HATHAWAY","2","$500.00","$900.00"',
      '"SPAXX**","FIDELITY GOVERNMENT MONEY MARKET","500","$1.00",""',
      '"AAPL 01/15/2027 200.00 C","CALL APPLE","1","$5.00","$400.00"',
      '"GME","GAMESTOP","-10","$20.00","$150.00"',
      '"Account Total","","","","$41,300.00"',
    ].join('\r\n');
    expect(parseBrokerCsv(csv)).toEqual([
      { ticker: 'TPB', shares: 1000, costBasis: 40 },
      { ticker: 'BRK.B', shares: 2, costBasis: 450 },
    ]);
  });

  it('adds up a stock held in two accounts and weighs its cost', () => {
    const csv = 'Account,Ticker,Shares,Average Cost\nA,MELI,1,1000\nB,MELI,3,2000';
    expect(parseBrokerCsv(csv)).toEqual([{ ticker: 'MELI', shares: 4, costBasis: 1750 }]);
  });

  it('reads semicolons and reports a file without a ticker column', () => {
    expect(parseBrokerCsv('Symbol;Qty\nTPB;5')).toEqual([{ ticker: 'TPB', shares: 5, costBasis: null }]);
    expect(parseBrokerCsv('Date,Amount\n2026-01-01,5')).toBeNull();
  });
});

describe('price alerts', () => {
  const alert = (over: Partial<PriceAlert> = {}): PriceAlert => ({
    id: 'a1',
    ticker: 'TPB',
    direction: 'above',
    price: 12,
    basePrice: 10,
    createdAt: '2026-12-02T10:00:00Z',
    ...over,
  });
  const reached = (a: PriceAlert, bars: DailyBar[]) => reachedPriceAlerts([a], { TPB: bars }).get(a.id);

  it('counts the first close at or past the price, and nothing from before it was set', () => {
    const bars = [bar('2026-12-01', 13), bar('2026-12-02', 10), bar('2026-12-03', 11.9), bar('2026-12-04', 12), bar('2026-12-05', 9)];
    expect(reached(alert(), bars)).toBe('2026-12-04');
    expect(reached(alert({ direction: 'below', price: 9 }), bars)).toBe('2026-12-05');
    expect(reached(alert({ price: 14 }), bars)).toBeUndefined();
  });

  it('does not mistake a dividend or a split for a move', () => {
    // A dividend lowers every earlier adjusted close; the printed close never went under 9.80.
    const dividend = [bar('2026-12-02', 10, 9.5), bar('2026-12-03', 9.8, 9.31), bar('2026-12-04', 9.9)];
    expect(reached(alert({ direction: 'below', price: 9.6 }), dividend)).toBeUndefined();
    // Ten for one: a printed 1.10 is 11 in the terms the reader used.
    const split = [bar('2026-12-02', 1), bar('2026-12-03', 1.1)];
    expect(reached(alert({ direction: 'below', price: 9 }), split)).toBeUndefined();
    expect(reached(alert({ price: 11 }), split)).toBe('2026-12-03');
  });

  it('tells the reader once, then forgets an alert that was removed', () => {
    const company = getLiveStore().companies[0];
    const a = alert({ ticker: company.ticker });
    const mine = portfolio({ priceAlerts: [a] });
    const items = buildAlertsForUser(mine, [], getLiveStore(), new Date('2026-12-01'), { reached: new Map([['a1', '2026-12-04']]) });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ key: priceKey(a), kind: 'price', date: '2026-12-04' });
    expect(settledKeys(mine, getLiveStore(), [priceKey(a), 'call:x'])).toEqual([]);
    expect(settledKeys(portfolio(), getLiveStore(), [priceKey(a), 'call:x'])).toEqual([priceKey(a)]);
  });
});

describe('screener', () => {
  it('reads back the address it writes and drops what it does not understand', () => {
    for (const s of READY_SCREENS) expect(screenQuery(parseScreen(s.query))).toBe(screenQuery(parseScreen(screenQuery(parseScreen(s.query)))));
    expect(parseScreen('pe=lte:20&growth=nonsense&side=__proto__&sort=pe:asc&sector=<script>')).toEqual([
      { field: 'pe', operator: 'lte', value: 20 },
    ]);
  });

  it('never counts a missing figure as a pass', () => {
    const cheap = { field: 'pe', operator: 'lte', value: 20 } as const;
    expect(matchesFilter(card('A', { peRatio: null }), cheap)).toBe(false);
    expect(matchesFilter(card('A', { peRatio: 20 }), cheap)).toBe(true);
  });

  it('needs every filter to hold', () => {
    const cards = [card('A', { peRatio: 10, calls: [call()] }), card('B', { peRatio: 10 }), card('C', { calls: [call()] })];
    expect(runScreen(cards, parseScreen('pe=lte:20&side=long')).map((c) => c.ticker)).toEqual(['A']);
  });

  it('returns something for every ready-made screen on the real data', () => {
    const cards = getCoverageCards();
    for (const s of READY_SCREENS) expect(runScreen(cards, parseScreen(s.query)).length, s.name).toBeGreaterThan(0);
  });

  it('reports only stocks that joined since the reader last looked', () => {
    const screen: SavedScreen = { id: 's', name: 'Cheap', query: 'pe=lte:20', known: ['A'], createdAt: '2026-12-01' };
    const cards = [card('A', { peRatio: 5 }), card('B', { peRatio: 5 })];
    const matches = newScreenMatches([screen], cards);
    expect(matches.map((m) => m.ticker)).toEqual(['B']);
    expect(newScreenMatches([{ ...screen, query: '' }], cards)).toEqual([]);
    // Once a stock leaves the screen, its return is news again.
    expect(settledKeys(portfolio(), getLiveStore(), [screenKey(matches[0]), 'screen:s:Z'], matches)).toEqual(['screen:s:Z']);
  });
});

describe('compare', () => {
  it('keeps known stocks in order, without repeats, up to four', () => {
    const cards = ['A', 'B', 'C', 'D', 'E'].map((t) => card(t));
    expect(parseCompared('b,zzz,a,B', cards)).toEqual(['B', 'A']);
    expect(parseCompared('a,b,c,d,e', cards)).toHaveLength(MAX_COMPARED);
    expect(parseCompared(null, cards)).toEqual([]);
  });

  it('names a strongest figure only when there is one', () => {
    expect(strongest([1, 3, null], 'high')).toBe(1);
    expect(strongest([1, 3, null], 'low')).toBe(0);
    expect(strongest([3, 3], 'high')).toBeNull();
    expect(strongest([3, null], 'high')).toBeNull();
    expect(strongest([1, 2], null)).toBeNull();
  });

  it('starts every line at zero on the same day', () => {
    const [a, b] = getCoverageCards().filter((c) => getDailyBars(c.ticker).length > 200);
    const { dates, series } = compareSeries([a.ticker, b.ticker], '3m');
    expect(series.map((s) => s.ticker)).toEqual([a.ticker, b.ticker, 'SPY']);
    for (const s of series) {
      expect(s.values).toHaveLength(dates.length);
      expect(s.values[0]).toBe(0);
    }
  });
});

describe('checkup', () => {
  const cards = new Map(
    [
      card('BIG', { currentPrice: 100, calls: [call({ health: 'broken' })] }),
      card('MID', { calls: [call({ direction: 'short' })] }),
      card('SML', { sector: 'Energy', sectorSlug: 'energy', insiderBuyers: 1, nextReport: '2027-01-10' }),
    ].map((c) => [c.ticker, c])
  );
  const asOf = '2026-12-31T00:00:00Z';

  it('weighs by money only when every covered stock has shares', () => {
    const partial = runCheckup(portfolio({ positions: [position('BIG', 1), position('MID')] }), cards, asOf);
    expect(partial.byMoney).toBe(false);
    expect(partial.holdings.map((h) => h.pct)).toEqual([50, 50]);
    const full = runCheckup(portfolio({ positions: [position('BIG', 1), position('MID', 2), position('SML', 3)] }), cards, asOf);
    expect(full.byMoney).toBe(true);
    expect(Math.round(full.holdings[0].pct)).toBe(67);
    expect(full.findings.map((f) => f.id)).toEqual(['failing', 'big-position', 'big-sector', 'short', 'reports', 'no-rule', 'insiders']);
  });

  it('leaves out stocks we do not cover and says so', () => {
    const { holdings, findings } = runCheckup(portfolio({ positions: [position('ZZZ')] }), cards, asOf);
    expect(holdings).toEqual([]);
    expect(findings.map((f) => f.id)).toEqual(['uncovered']);
  });

  it('charts a mix that lands between its parts', () => {
    const tickers = getCoverageCards().filter((c) => getDailyBars(c.ticker).length > 260).slice(0, 2).map((c) => c.ticker);
    const alone = tickers.map((ticker) => mixSeries([{ ticker, weight: 5 }])!.mix.at(-1)!);
    const both = mixSeries(tickers.map((ticker) => ({ ticker, weight: 5 })))!;
    expect(both.mix[0]).toBe(0);
    expect(both.mix.at(-1)!).toBeCloseTo((alone[0] + alone[1]) / 2, 0);
    expect(mixSeries([{ ticker: 'NOPE', weight: 1 }])).toBeNull();
  });
});

describe('the reader’s own calls', () => {
  const own = (over: Partial<OwnCall> = {}): OwnCall => ({
    id: 'o1',
    ticker: 'X',
    direction: 'long',
    openedOn: '2026-12-01',
    closedOn: null,
    reason: '',
    createdAt: '2026-12-01T12:00:00Z',
    ...over,
  });
  const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-08'];
  const prices = { X: days.map((d, i) => bar(d, 10 + i)), SPY: days.map((d) => bar(d, 100)) };

  it('gets the same score as an author’s call on the same day', () => {
    const theirs = getCalls().find((c) => c.status === 'scored')!;
    const mine = scoreOwnCall(
      own({ ticker: theirs.ticker, direction: theirs.direction, openedOn: theirs.publishedAt.slice(0, 10) }),
      theirs.benchmarkTicker,
      getLiveStore().dailyPrices
    );
    expect(mine).toMatchObject({ status: 'scored', entryDate: theirs.entryDate, returnPct: theirs.returnPct, alphaPct: theirs.alphaPct });
  });

  it('starts at the next open, waits five sessions and stops when closed', () => {
    expect(scoreOwnCall(own(), 'SPY', prices)).toMatchObject({ status: 'scored', entryDate: '2026-12-02', sessions: 5 });
    expect(scoreOwnCall(own({ closedOn: '2026-12-04' }), 'SPY', prices)).toMatchObject({ status: 'too_new', lastDate: '2026-12-04' });
    expect(scoreOwnCall(own({ openedOn: '2026-12-08' }), 'SPY', prices).status).toBe('waiting');
    expect(scoreOwnCall(own({ openedOn: '2020-01-01' }), 'SPY', prices).status).toBe('no_prices');
  });

  it('marks calls written down after the fact', () => {
    expect(loggedLate(own())).toBe(false);
    expect(loggedLate(own({ openedOn: '2026-11-01' }))).toBe(true);
  });
});

describe('calendar', () => {
  const reports = ['2026-11-04', '2026-08-05', '2026-05-06', '2026-02-20', '2025-11-05', '2025-08-06'].map((filedAt, i) => ({
    form: i === 3 ? '10-K' : '10-Q',
    filedAt,
  }));

  it('expects a report when the company filed the same one a year earlier', () => {
    expect(estimateNextReport({ reports, secHighlights: [] }, '2026-12-31')).toEqual({ date: '2027-02-19', basis: 'last_year' });
  });

  it('falls back to a usual gap, and gives up on a company that went quiet', () => {
    const one = { reports: [{ form: '10-Q', filedAt: '2026-08-05' }], secHighlights: [] };
    expect(estimateNextReport(one, '2026-09-01')).toEqual({ date: '2026-11-04', basis: 'last_report' });
    expect(estimateNextReport(one, '2027-06-01')).toBeNull();
    expect(estimateNextReport({ reports: [], secHighlights: [] }, '2026-09-01')).toBeNull();
  });

  it('counts trading days without weekends', () => {
    expect(addSessions('2026-12-31', 1)).toBe('2027-01-01');
    expect(addSessions('2027-01-01', 1)).toBe('2027-01-04');
  });

  it('lists real dates in order, none of them in the past', () => {
    const items = getCalendar();
    const today = getLiveStore().lastUpdatedAt.slice(0, 10);
    expect(items.length).toBeGreaterThan(20);
    expect(items.every((i) => i.date >= today)).toBe(true);
    expect(items.map((i) => i.date)).toEqual([...items.map((i) => i.date)].sort());
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(buildCalendar([], [], [], today)).toEqual([]);
  });

  it('writes a file calendar apps accept', () => {
    const item: CalendarItem = {
      id: 'report:x',
      date: '2027-01-31',
      type: 'report',
      ticker: 'X',
      companySlug: 'x',
      companyName: 'X',
      title: 'X, Inc. should report',
      detail: `Long; ${'é'.repeat(60)}`,
    };
    const ics = toIcs([calendarEvent(item)], new Date('2026-12-31T08:09:10.123Z'));
    expect(ics).toContain('DTSTAMP:20261231T080910Z\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270131\r\nDTEND;VALUE=DATE:20270201\r\n');
    expect(ics).toContain('SUMMARY:X: X\\, Inc. should report (estimated date)');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(ics.replace(/\r\n /g, '')).toContain('é'.repeat(60));
  });
});

describe('call receipts', () => {
  it('ends the chart on the scored return', () => {
    for (const c of getCalls().filter((x) => x.status === 'scored').slice(0, 25)) {
      const range = chartRange(c.ticker, c.benchmarkTicker, c.entryDate)!;
      expect(range.stock.at(-1), c.id).toBeCloseTo(c.priceVsEntryPct!, 1);
    }
  });

  it('words a win and a loss the same way', () => {
    const scored = getCalls().find((c) => c.status === 'scored')!;
    expect(verdict({ ...scored, alphaPct: 1 })).toBe('1 point ahead of the index');
    expect(verdict({ ...scored, alphaPct: -12.5 })).toBe('12.5 points behind the index');
    expect(verdict({ ...scored, status: 'too_new' })).toBe('Too new to score');
    expect(getCallById(scored.id)).toBe(scored);
    expect(getCallById('nope')).toBeNull();
  });
});
