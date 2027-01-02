import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VERIFIED_AUTHORS,
  VERIFIED_COMPANIES,
  VERIFIED_PITCHES,
  VERIFIED_THESIS_CLAIMS,
} from '@/data/verified-seed';
import { reviewStatus } from '@/engine/ingestors/rss-ingestor';
import { stripHtml } from '@/lib/html';
import { mergeDailyBars } from '@/engine/market-provider';
import { computeNextOpenReturn } from '@/engine/returns';
import {
  assignClaims,
  findStoreLosses,
  historyStart,
  measurePitch,
  withoutInventedText,
} from '@/engine/run-pipeline';
import { readHistory } from '@/engine/financial-history';
import {
  computeValuationRatios,
  evaluateThesisClaim,
  readFilings,
  readFundamentals,
  readIssuer,
  type CompanyFacts,
} from '@/engine/thesis-evaluator';
import { matchCompanySafely } from '@/engine/ticker-resolver';
import type { DailyBar, EngineStore, Pitch } from '@/lib/types';

const AS_OF = '2026-12-29';
const tpb = VERIFIED_COMPANIES.find((c) => c.ticker === 'TPB')!;
const tpbPitch = VERIFIED_PITCHES.find((p) => p.companyId === tpb.id)!;

type Row = [start: string | null, end: string, usdM: number, form?: string, filed?: string];

function facts(concepts: Record<string, Row[]>, shares: Row[] = []): CompanyFacts {
  const toRows = (rows: Row[], scale: number) =>
    rows.map(([start, end, val, form = '10-Q', filed = end]) => ({
      ...(start ? { start } : {}),
      end,
      val: val * scale,
      form,
      filed,
    }));
  const usGaap: NonNullable<NonNullable<CompanyFacts['facts']>['us-gaap']> = {};
  for (const [name, rows] of Object.entries(concepts)) {
    usGaap[name] = { units: { USD: toRows(rows, 1_000_000) } };
  }
  if (shares.length) {
    usGaap.WeightedAverageNumberOfDilutedSharesOutstanding = { units: { shares: toRows(shares, 1_000_000) } };
  }
  return { facts: { 'us-gaap': usGaap } };
}

/** Fiscal 2025 plus nine months of 2026, with the year-earlier nine months. */
function yearToDate(year: number, now: number, before: number, restatedBefore?: number): Row[] {
  return [
    ['2025-01-01', '2025-09-30', before, '10-Q', '2025-11-05'],
    ['2025-01-01', '2025-12-31', year, '10-K', '2026-02-20'],
    ['2026-01-01', '2026-09-30', now, '10-Q', '2026-11-05'],
    ['2025-01-01', '2025-09-30', restatedBefore ?? before, '10-Q', '2026-11-05'],
  ];
}

const bar = (date: string, close: number, adjClose = close): DailyBar => ({
  date,
  open: close,
  high: close,
  low: close,
  close,
  adjClose,
  volume: 1000,
});

describe('XBRL fundamentals', () => {
  it('ignores a tag the filer abandoned, even when it is listed first', () => {
    const f = readFundamentals(
      facts({
        Revenues: [['2017-01-01', '2017-12-31', 285.8, '10-K']],
        RevenueFromContractWithCustomerIncludingAssessedTax: yearToDate(463, 418, 342),
      }),
      AS_OF
    );
    expect(f.revenueUsdM).toBe(539); // 463 + 418 − 342
  });

  it("does not take a year's total for the last quarter when a filing gives it those dates", () => {
    const nine: Row[] = [
      ['2025-01-01', '2025-09-30', 15_900, '10-Q', '2025-11-05'],
      ['2026-01-01', '2026-03-31', 5_700, '10-Q', '2026-05-05'],
      ['2026-04-01', '2026-06-30', 5_900, '10-Q', '2026-08-05'],
      ['2026-07-01', '2026-09-30', 6_100, '10-Q', '2026-11-05'],
      ['2026-01-01', '2026-09-30', 17_700, '10-Q', '2026-11-05'],
    ];
    const read = (rows: Row[]) => {
      const file = facts({ Revenues: [...nine, ...rows] });
      return [readHistory(file, AS_OF)?.periods.find((p) => p.end === '2025-12-31')?.revenueUsdM, readFundamentals(file, AS_OF).revenueUsdM];
    };
    const last = (val: number): Row => ['2025-10-01', '2025-12-31', val, '10-K', '2026-02-20'];
    const year = (val: number): Row => ['2025-01-01', '2025-12-31', val, '10-K', '2026-02-20'];
    expect(read([last(21_800)])).toEqual([5_900, 23_600]);
    expect(read([last(21_800), year(21_800)])).toEqual([5_900, 23_600]);
    expect(read([last(5_900), year(21_800)])).toEqual([5_900, 23_600]);
    // A business that really does earn that much in its last quarter has a larger year to show for it.
    expect(read([last(21_800), year(37_700)])).toEqual([21_800, 39_500]);
  });

  it('reports nothing when every tag is older than about 18 months', () => {
    const f = readFundamentals(
      facts({ Revenues: [['2024-01-01', '2024-12-31', 100, '10-K']] }),
      AS_OF
    );
    expect(f.revenueUsdM).toBeNull();
    expect(f.operatingMarginPct).toBeNull();
  });

  it('takes margin parts from the same twelve months', () => {
    const f = readFundamentals(
      facts({
        Revenues: yearToDate(1000, 900, 700), // 1,200 to September 2026
        OperatingIncomeLoss: [['2025-01-01', '2025-12-31', 100, '10-K', '2026-02-20']], // only the year
      }),
      AS_OF
    );
    expect(f.revenueUsdM).toBe(1200);
    expect(f.operatingMarginPct).toBe(10); // 100 / 1,000, never 100 / 1,200
  });

  it('reads capital spending filed as other productive assets, as Verizon does', () => {
    const f = readFundamentals(
      facts({
        NetCashProvidedByUsedInOperatingActivities: yearToDate(37137, 29936, 28023),
        PaymentsToAcquireOtherProductiveAssets: yearToDate(17011, 11926, 12263),
      }),
      AS_OF
    );
    expect(f.fcfUsdM).toBe(22376); // 39,050 of operating cash less 16,674
  });

  it('subtracts the prior-year stretch as first filed after a division was sold', () => {
    const f = readFundamentals(facts({ Revenues: yearToDate(1000, 500, 700, 450) }), AS_OF);
    expect(f.revenueUsdM).toBe(800); // the fiscal year still holds the sold division, and so does 700
  });

  it('does not subtract a stretch that includes a division the fiscal year already left out', () => {
    const f = readFundamentals(
      facts({
        Revenues: [
          ['2024-01-01', '2024-12-31', 4206, '10-K', '2025-02-26'],
          ['2024-01-01', '2024-12-31', 1383, '10-K', '2026-02-20'],
          ...yearToDate(1932, 938, 4130, 898),
        ],
      }),
      AS_OF
    );
    expect(f.revenueUsdM).toBe(1932); // the last full year, not 1,932 + 938 − 4,130
  });

  it('compares the latest quarter with the same quarter a year earlier', () => {
    const f = readFundamentals(
      facts({
        Revenues: [
          ['2025-07-01', '2025-09-30', 100],
          ['2025-01-01', '2025-12-31', 400, '10-K'],
          ['2026-04-01', '2026-06-30', 150],
          ['2026-07-01', '2026-09-30', 120],
        ],
      }),
      AS_OF
    );
    expect(f.revenueGrowthYoyPct).toBe(20);
  });

  it('does not count the current portion of debt twice', () => {
    const f = readFundamentals(
      facts({
        LongTermDebt: [[null, '2026-09-30', 268]],
        LongTermDebtNoncurrent: [[null, '2026-09-30', 204]],
        LongTermDebtCurrent: [[null, '2026-09-30', 64]],
      }),
      AS_OF
    );
    expect(f.totalDebtUsdM).toBe(268);
  });

  it('leaves the share count of a foreign filer out, since its US price is per ADS', () => {
    const rows: Row[] = [['2025-01-01', '2025-12-31', 500, '20-F', '2026-03-01']];
    expect(readFundamentals(facts({}, rows), AS_OF).dilutedShares).toBeNull();
    const domestic: Row[] = [['2025-01-01', '2025-12-31', 500, '10-K', '2026-03-01']];
    expect(readFundamentals(facts({}, domestic), AS_OF).dilutedShares).toBe(500_000_000);
  });

  it('gives no price-based ratio without a market cap', () => {
    const f = readFundamentals(facts({ NetIncomeLoss: yearToDate(100, 80, 70) }), AS_OF);
    const ratios = computeValuationRatios(50, 0, f);
    expect(ratios.marketCapUsdM).toBe(0);
    expect(ratios.peRatio).toBeNull();
  });
});

describe('SEC submissions', () => {
  const recent = {
    form: ['8-K', '4', '8-K', '8-K', '8-K', '10-Q', '10-K'],
    filingDate: ['2026-12-20', '2026-12-18', '2026-12-10', '2026-12-01', '2026-11-20', '2026-11-05', '2026-02-20'],
    accessionNumber: Array.from({ length: 7 }, (_, i) => `0001-26-00000${i}`),
    primaryDocument: Array.from({ length: 7 }, (_, i) => `doc${i}.htm`),
    primaryDocDescription: [],
    isXBRL: [0, 0, 0, 0, 0, 1, 1],
  };

  it('cites the periodic report behind the figures, not a newer 8-K', () => {
    const { periodic, recent: shown } = readFilings('0001290677', recent);
    expect(periodic).toMatchObject({ filingType: 'SEC 10-Q', filedAt: '2026-11-05' });
    expect(periodic!.url).toContain('/doc5.htm');
    expect(shown).toHaveLength(4);
    expect(shown).toContain(periodic);
  });

  it('accepts a 6-K only when it carries the financial data', () => {
    const foreign = { ...recent, form: ['6-K', '6-K', '20-F', '6-K', '6-K', '6-K', '6-K'], isXBRL: [0, 1, 1, 0, 0, 0, 0] };
    expect(readFilings('1', foreign).periodic).toMatchObject({ filingType: 'SEC 6-K', filedAt: '2026-12-18' });
  });

  it('reads sector, industry and country from the issuer record', () => {
    const at = (business: object) =>
      readIssuer({ sic: '7372', sicDescription: 'Services-Prepackaged  Software', addresses: { business } });
    expect(at({ stateOrCountryDescription: 'NY' })).toEqual({
      sector: 'Technology',
      industry: 'Services-Prepackaged Software',
      country: { name: 'United States', code: 'US' },
    });
    expect(at({ stateOrCountryDescription: '', country: 'Ontario, Canada' }).country).toEqual({ name: 'Canada', code: 'CA' });
    expect(at({ stateOrCountryDescription: 'Costa Rica' }).country).toEqual({ name: 'Costa Rica', code: 'CR' });
    expect(readIssuer({ sic: '' })).toEqual({ sector: null, industry: null, country: null });
  });
});

describe('Claims', () => {
  const call: Pitch = { ...tpbPitch, id: 'p-call', stance: 'long' };

  it('marks standard checks as ours and gives coverage none', () => {
    const claims = assignClaims([], [call, { ...call, id: 'p-coverage', stance: 'watch' }]);
    expect(claims).toHaveLength(3);
    expect(claims.every((c) => c.origin === 'standard' && c.pitchId === 'p-call')).toBe(true);
  });

  it('keeps claims written for a pitch and marks them as such', () => {
    const own = VERIFIED_THESIS_CLAIMS.filter((c) => c.pitchId === tpbPitch.id);
    const claims = assignClaims(own, [tpbPitch]);
    expect(claims.map((c) => c.id)).toEqual(own.map((c) => c.id));
    expect(claims.every((c) => c.origin === 'thesis')).toBe(true);
  });

  it('keeps a stored grade unless the call changed sides', () => {
    const graded = assignClaims([], [call]).map((c) => ({ ...c, status: 'on_track' as const }));
    expect(assignClaims(graded, [call]).map((c) => c.status)).toEqual(['on_track', 'on_track', 'on_track']);
    const flipped = assignClaims(graded, [{ ...call, stance: 'short' }]);
    expect(flipped.map((c) => c.status)).toEqual(['unresolved', 'unresolved', 'unresolved']);
    expect(flipped[0]).toMatchObject({ operator: '<=', targetValue: 10 });
  });

  it('withdraws a grade when the filings no longer support a figure', () => {
    const graded = {
      ...assignClaims([], [call])[0],
      status: 'broken' as const,
      latestObservedValue: -44.2,
      latestFilingUrl: 'https://www.sec.gov/old',
    };
    expect(evaluateThesisClaim(graded, { revenue_growth_yoy_pct: null }, 'https://www.sec.gov/new', '2026-11-05')).toMatchObject({
      status: 'unresolved',
      latestObservedValue: null,
      latestFilingUrl: null,
    });
  });
});

describe('Price history and returns', () => {
  it('reaches back to before the earliest post, and at least a year', () => {
    const now = Date.parse('2026-12-29T00:00:00Z');
    expect(historyStart(['2024-01-11T14:00:00Z', '2026-05-01T00:00:00Z'], now)).toBe('2024-01-01');
    expect(historyStart(['2026-12-20T00:00:00Z'], now)).toBe('2025-11-14');
  });

  it('puts stored bars on the new basis after a split and a dividend', () => {
    const stored = [bar('2026-01-05', 100, 98), bar('2026-01-06', 110, 107.8)];
    // Since then: a 2-for-1 split, and a dividend that lowers every earlier adjusted price
    const fresh = [bar('2026-01-06', 55, 53.9), bar('2026-01-07', 56, 56)];
    const merged = mergeDailyBars(stored, fresh);
    expect(merged.map((b) => b.date)).toEqual(['2026-01-05', '2026-01-06', '2026-01-07']);
    expect(merged[0]).toMatchObject({ close: 50, adjClose: 49, volume: 2000 });
    expect(merged[1]).toBe(fresh[0]);
    expect(mergeDailyBars(stored, [])).toBe(stored);
  });

  it('has no return without a real entry, and clears one that was stored', () => {
    const bars = [bar('2026-10-01', 50), bar('2026-10-02', 52)];
    const bench = [bar('2026-10-01', 200), bar('2026-10-02', 201)];
    expect(computeNextOpenReturn('2026-10-02T15:00:00Z', 'long', bars, bench)).toBeNull(); // no next session yet
    expect(computeNextOpenReturn('2024-01-11T15:00:00Z', 'long', bars, bench)).toBeNull(); // history starts later

    const stale: Pitch = {
      ...tpbPitch,
      stance: 'long',
      publishedAt: '2024-01-11T15:00:00Z',
      entryTradeDate: '2025-11-24',
      priceAtPitch: 40,
      sp500AtPitch: 200,
      returnSincePitchPct: 80,
      sp500ReturnPct: 10,
      alphaPct: 70,
    };
    expect(measurePitch(stale, 'IWM', { TPB: bars, IWM: bench })).toMatchObject({
      entryTradeDate: null,
      priceAtPitch: 0,
      sp500AtPitch: 0,
      returnSincePitchPct: 0,
      sp500ReturnPct: 0,
      alphaPct: 0,
    });
  });
});

describe('Harvested text', () => {
  const about = { kind: 'call', direction: 'long', basis: 'inferred', reason: null, isUpdate: false } as const;
  const coverage = { kind: 'coverage', direction: null, basis: null, isUpdate: false } as const;

  it('publishes only dated posts that surely are about the company', () => {
    const status = (over: Partial<Parameters<typeof reviewStatus>[0]>) =>
      reviewStatus({ matchConfidence: 'high', classification: about, isDated: true, ...over });
    expect(status({})).toBe('published');
    expect(status({ classification: { ...coverage, reason: 'roundup' } })).toBe('published');
    expect(status({ matchConfidence: 'medium' })).toBe('pending_review');
    expect(status({ classification: { ...coverage, reason: 'subject_unverified' } })).toBe('pending_review');
    expect(status({ isDated: false })).toBe('pending_review');
  });

  it('is only certain when the headline names the company', () => {
    const wise = { ...tpb, id: 'co-wse', ticker: 'WSE', name: 'Wise plc' };
    expect(matchCompanySafely('Turning Point Brands: a deep dive', '', [wise, tpb])).toEqual({ company: tpb, confidence: 'high' });
    expect(matchCompanySafely('Smokeless pouches', 'We look at Turning Point Brands', [tpb])?.confidence).toBe('medium');
    expect(matchCompanySafely('A wise way to size positions', '', [wise])?.confidence).toBe('medium');
  });

  it('decodes escaped markup and entities without touching the words', () => {
    expect(stripHtml('&lt;p&gt;P/E &lt; 10 &amp;amp; it&#x2019;s &#8220;cheap&#8221; &#128165;&lt;/p&gt;')).toBe(
      'P/E < 10 & it\'s "cheap" 💥'
    );
  });

  it('removes quotes that earlier runs made up, and nothing else', () => {
    const made = withoutInventedText({
      ...tpbPitch,
      supportingQuote: 'TPB: Q3 notes — published by Yet Another Value Blog.',
      summary: 'TPB: Q3 notes — independent equity research by Yet Another Value Blog.',
    });
    expect(made).toMatchObject({ supportingQuote: '', summary: '' });
    expect(withoutInventedText(tpbPitch)).toEqual(tpbPitch);
  });
});

describe('Snapshot safety', () => {
  const store: EngineStore = {
    companies: [tpb],
    authors: VERIFIED_AUTHORS.filter((a) => a.id === tpbPitch.authorId),
    pitches: [{ ...tpbPitch, status: 'published' }],
    claims: VERIFIED_THESIS_CLAIMS.filter((c) => c.pitchId === tpbPitch.id),
    dailyPrices: { TPB: [bar('2026-12-28', 100), bar('2026-12-29', 101)] },
    engineRuns: [],
    lastUpdatedAt: '2026-12-29T00:00:00Z',
  };
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-store-'));
    file = path.join(dir, 'engine-store.json');
    vi.resetModules();
    vi.stubEnv('ENGINE_STORE_PATH', file);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('names everything a new snapshot would lose', () => {
    expect(findStoreLosses(store, store)).toEqual([]);
    expect(findStoreLosses(store, { ...store, companies: [], pitches: [], dailyPrices: { TPB: [] } })).toEqual([
      `1 published pitches (${tpbPitch.id})`,
      `1 companies (${tpb.id})`,
      '1 priced tickers (TPB)',
    ]);
    const archived = store.pitches.map((p) => ({ ...p, status: 'archived' as const }));
    expect(findStoreLosses(store, { ...store, pitches: archived })).toEqual([]);
  });

  it('replaces the snapshot in one step at ENGINE_STORE_PATH', async () => {
    const repository = await import('@/lib/repository');
    expect(repository.STORE_PATH).toBe(file);
    repository.saveEngineStore(store);
    expect(fs.readdirSync(dir)).toEqual(['engine-store.json']);
    expect(JSON.parse(fs.readFileSync(file, 'utf-8'))).toEqual(store);
  });

  it('refuses a damaged snapshot instead of starting over from the seed', async () => {
    fs.writeFileSync(file, '{"companies": [');
    const { runAutonomousEngine } = await import('@/engine/run-pipeline');
    const run = await runAutonomousEngine();
    expect(run.status).toBe('failed');
    expect(fs.readFileSync(file, 'utf-8')).toBe('{"companies": [');
  });

  it('keeps everything on record when every source is down', async () => {
    fs.writeFileSync(file, JSON.stringify(store));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const { runAutonomousEngine } = await import('@/engine/run-pipeline');
    const run = await runAutonomousEngine();
    expect(run.status).toBe('completed');

    const after = JSON.parse(fs.readFileSync(file, 'utf-8')) as EngineStore;
    expect(findStoreLosses(store, after)).toEqual([]);
    expect(after.dailyPrices).toEqual(store.dailyPrices);
    expect(after.companies[0]).toMatchObject({
      ttmRevenueUsdM: tpb.ttmRevenueUsdM,
      operatingMarginPct: tpb.operatingMarginPct,
      secHighlights: tpb.secHighlights,
    });
  });

  it('takes a new post from feed to graded call', async () => {
    fs.writeFileSync(file, JSON.stringify(store));
    const { PUBLIC_RESEARCH_FEEDS } = await import('@/engine/sources');
    const feed = PUBLIC_RESEARCH_FEEDS.find((f) => f.defaultStance === 'long' && f.authorId !== tpbPitch.authorId)!;
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const item = (title: string, slug: string) =>
      `<item><title>${title}</title><link>https://example.com/${slug}</link><pubDate>${new Date(Date.now() - 20 * 86_400_000).toUTCString()}</pubDate><description>Brief notes.</description></item>`;
    const quarter = (end: string, val: number) => ({ start: day(-120 - 90), end, val, form: '10-Q', filed: end });
    const timestamps = Array.from({ length: 40 }, (_, i) => Math.floor(Date.now() / 1000) - (39 - i) * 86_400);
    const prices = timestamps.map((_, i) => 100 + i);

    vi.stubGlobal('fetch', async (input: string) => {
      const url = String(input);
      if (url === feed.rssUrl) {
        return new Response(`<rss>${item('Acme Robotics (ACMR): why I’m buying', 'acme')}${item('Pouches: $TPB, $ACMR and $MO', 'pouches')}</rss>`);
      }
      if (url.endsWith('company_tickers.json')) {
        return Response.json({ 0: { cik_str: 42, ticker: 'ACMR', title: 'ACME ROBOTICS INC' } });
      }
      if (url.includes('/v8/finance/chart/')) {
        const quote = { open: prices, high: prices, low: prices, close: prices, volume: prices };
        return Response.json({ chart: { result: [{ timestamp: timestamps, indicators: { quote: [quote], adjclose: [{ adjclose: prices }] } }] } });
      }
      if (url.includes('CIK0000000042') && url.includes('submissions')) {
        return Response.json({
          sic: '3569',
          sicDescription: 'General Industrial Machinery & Equipment, NEC',
          addresses: { business: { stateOrCountryDescription: 'Germany' } },
          filings: { recent: { form: ['8-K', '10-Q'], filingDate: [day(-5), day(-60)], accessionNumber: ['1-1', '1-2'], primaryDocument: ['a.htm', 'q.htm'] } },
        });
      }
      if (url.includes('CIK0000000042') && url.includes('companyfacts')) {
        return Response.json({
          facts: { 'us-gaap': { Revenues: { units: { USD: [quarter(day(-120), 100e6)] } }, OperatingIncomeLoss: { units: { USD: [quarter(day(-120), 12e6)] } } } },
        });
      }
      return new Response('', { status: 503 });
    });

    const { runAutonomousEngine } = await import('@/engine/run-pipeline');
    const run = await runAutonomousEngine();
    expect(run.errorMessage).toBeUndefined();
    const after = JSON.parse(fs.readFileSync(file, 'utf-8')) as EngineStore;

    expect(after.companies.find((c) => c.ticker === 'ACMR')).toMatchObject({
      sector: 'Industrials',
      country: 'Germany',
      countryCode: 'DE',
      operatingMarginPct: 12,
      marketCapUsdM: 0,
      aiBullCase: [],
    });
    const post = after.pitches.find((p) => p.canonicalUrl === 'https://example.com/acme')!;
    expect(post).toMatchObject({ status: 'published', stance: 'long', supportingQuote: 'Brief notes.' });
    expect(post.entryTradeDate! > post.publishedAt.slice(0, 10)).toBe(true);

    const claims = after.claims.filter((c) => c.pitchId === post.id);
    expect(claims.map((c) => c.origin)).toEqual(['standard', 'standard', 'standard']);
    expect(claims[1]).toMatchObject({ status: 'on_track', latestObservedValue: 12, latestFilingDate: day(-60) });

    // A list of three stocks is coverage: no side, no return, no checks
    const roundup = after.pitches.find((p) => p.canonicalUrl === 'https://example.com/pouches')!;
    expect(roundup).toMatchObject({ stance: 'watch', entryTradeDate: null, alphaPct: 0 });
    expect(after.claims.some((c) => c.pitchId === roundup.id)).toBe(false);
  });
});
