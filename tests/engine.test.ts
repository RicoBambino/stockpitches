import { describe, expect, it } from 'vitest';
import { matchCompanySafely } from '@/engine/ticker-resolver';
import {
  buildAlignedBenchmarkSeries,
  computeNextOpenReturn,
  computeOneDayChangePct,
  splitAdjustedOpen,
} from '@/engine/returns';
import { computeThesisHealth, evaluateThesisClaim } from '@/engine/thesis-evaluator';
import { PUBLIC_RESEARCH_FEEDS } from '@/engine/sources';
import {
  VERIFIED_AUTHORS,
  VERIFIED_COMPANIES,
  VERIFIED_PITCHES,
} from '@/data/verified-seed';
import type { Company, DailyBar, ThesisClaim } from '@/lib/types';

function makeDummyCompany(overrides: Partial<Company>): Company {
  return {
    ...VERIFIED_COMPANIES[0],
    ...overrides,
  };
}

describe('Ticker disambiguation (stopword safety)', () => {
  const bloomEnergy = makeDummyCompany({
    id: 'co-be',
    ticker: 'BE',
    slug: 'be',
    name: 'Bloom Energy Corporation',
  });
  const tpb = VERIFIED_COMPANIES.find((c) => c.ticker === 'TPB')!;

  it('never false-matches English stopword BE in all-caps headlines', () => {
    const match = matchCompanySafely(
      'CAN THIS SMALL CAP BE THE NEXT COMPOUNDER?',
      'A general macro note discussing what COULD BE next in 2027.',
      [bloomEnergy, tpb]
    );
    expect(match).toBeNull();
  });

  it('matches ambiguous ticker when prefixed with $ or exchange or company name', () => {
    expect(
      matchCompanySafely('Deep dive on $BE fuel cell margins', '', [bloomEnergy])?.ticker
    ).toBe('BE');
    expect(
      matchCompanySafely('Research note (NYSE: BE)', '', [bloomEnergy])?.ticker
    ).toBe('BE');
    expect(
      matchCompanySafely('Bloom Energy solid oxide backlog review', '', [bloomEnergy])?.ticker
    ).toBe('BE');
  });

  it('matches unambiguous tickers and company names cleanly', () => {
    expect(
      matchCompanySafely('$TPB: Can Turning Point Brands Be the Third Player?', '', [
        bloomEnergy,
        tpb,
      ])?.ticker
    ).toBe('TPB');
  });
});

describe('Return & 1D math (T+1 next trading day open)', () => {
  const stockBars: DailyBar[] = [
    { date: '2026-10-01', open: 50, high: 52, low: 49, close: 51, adjClose: 51, volume: 100000 },
    { date: '2026-10-02', open: 52, high: 54, low: 51, close: 53, adjClose: 53, volume: 120000 },
    { date: '2026-10-05', open: 53, high: 56, low: 52, close: 55, adjClose: 55, volume: 110000 },
    { date: '2026-10-06', open: 55, high: 58, low: 54, close: 57.2, adjClose: 57.2, volume: 130000 },
  ];

  const benchBars: DailyBar[] = [
    { date: '2026-10-01', open: 200, high: 202, low: 199, close: 200, adjClose: 200, volume: 1000000 },
    { date: '2026-10-02', open: 200, high: 203, low: 199, close: 201, adjClose: 201, volume: 1000000 },
    { date: '2026-10-05', open: 201, high: 204, low: 200, close: 203, adjClose: 203, volume: 1000000 },
    { date: '2026-10-06', open: 203, high: 205, low: 202, close: 204, adjClose: 204, volume: 1000000 },
  ];

  it('computes true 1D close-to-close change (not 1Y)', () => {
    // 55 -> 57.2 = +4.00%
    expect(computeOneDayChangePct(stockBars)).toBe(4);
  });

  it('adjusts open price for splits using adjClose / close ratio', () => {
    const splitBar: DailyBar = {
      date: '2026-10-02',
      open: 100,
      high: 104,
      low: 98,
      close: 102,
      adjClose: 51, // 2:1 split adjustment
      volume: 1000,
    };
    expect(splitAdjustedOpen(splitBar)).toBe(50);
  });

  it('measures long returns strictly from T+1 open vs benchmark', () => {
    const res = computeNextOpenReturn('2026-10-01T14:00:00Z', 'long', stockBars, benchBars);
    expect(res).not.toBeNull();
    // T+1 is 2026-10-02 open = 52; latest close = 57.2 => +10.0%
    expect(res!.entryTradeDate).toBe('2026-10-02');
    expect(res!.entryPriceOpen).toBe(52);
    expect(res!.returnSincePitchPct).toBe(10);
    // Benchmark 200 -> 204 => +2.0%; alpha = +8.0%
    expect(res!.benchmarkReturnPct).toBe(2);
    expect(res!.alphaPct).toBe(8);
  });

  it('inverts return sign for short pitches', () => {
    const res = computeNextOpenReturn('2026-10-01T14:00:00Z', 'short', stockBars, benchBars);
    expect(res!.returnSincePitchPct).toBe(-10);
    expect(res!.alphaPct).toBe(-12);
  });

  it('builds real aligned stock vs benchmark series without synthetic distortion', () => {
    const series = buildAlignedBenchmarkSeries('2026-10-02', stockBars, benchBars);
    expect(series).toHaveLength(3);
    expect(series[0].date).toBe('2026-10-02');
    expect(series[2].stockPct).toBe(10);
    expect(series[2].benchmarkPct).toBe(2);
  });
});

describe('Living Thesis claim evaluator & health rollup', () => {
  const baseClaim: ThesisClaim = {
    id: '00000000-0000-4000-8000-000000000001',
    pitchId: 'p-1',
    companyId: 'co-1',
    claimOrder: 1,
    claimType: 'xbrl_metric',
    statement: 'Gross margin >= 50%',
    metricKey: 'gross_margin_pct',
    operator: '>=',
    targetValue: 50,
    deadlineDate: '2027-06-30',
    status: 'unresolved',
    latestObservedValue: null,
    latestEvidenceSummary: null,
    latestFilingUrl: null,
    latestFilingDate: null,
    updatedAt: '2026-12-24T00:00:00Z',
  };

  it('marks >= claim on_track, watch, or broken accurately', () => {
    expect(
      evaluateThesisClaim(baseClaim, { gross_margin_pct: 52.1 }, 'https://sec.gov/10q', '2026-11-01')
        .status
    ).toBe('on_track');

    // Within 15% tolerance band (50 - 7.5 = 42.5)
    expect(
      evaluateThesisClaim(baseClaim, { gross_margin_pct: 45.0 }, 'https://sec.gov/10q', '2026-11-01')
        .status
    ).toBe('watch');

    // Beyond tolerance band => broken
    expect(
      evaluateThesisClaim(baseClaim, { gross_margin_pct: 35.0 }, 'https://sec.gov/10q', '2026-11-01')
        .status
    ).toBe('broken');
  });

  it('handles <= guardrail claims for short pitches and dilution caps', () => {
    const shortClaim: ThesisClaim = {
      ...baseClaim,
      metricKey: 'operating_margin_pct',
      operator: '<=',
      targetValue: 5,
    };
    expect(evaluateThesisClaim(shortClaim, { operating_margin_pct: 3.6 }, null, null).status).toBe(
      'on_track'
    );
    expect(evaluateThesisClaim(shortClaim, { operating_margin_pct: 6.0 }, null, null).status).toBe(
      'watch'
    );
    expect(evaluateThesisClaim(shortClaim, { operating_margin_pct: 12.0 }, null, null).status).toBe(
      'broken'
    );
  });

  it('rolls up claim statuses into overall ThesisHealth transparently', () => {
    expect(computeThesisHealth([])).toBe('pending_filings');
    expect(computeThesisHealth([{ ...baseClaim, status: 'on_track' }])).toBe('intact');
    expect(
      computeThesisHealth([
        { ...baseClaim, status: 'on_track' },
        { ...baseClaim, status: 'watch' },
      ])
    ).toBe('under_pressure');
    expect(
      computeThesisHealth([
        { ...baseClaim, status: 'on_track' },
        { ...baseClaim, status: 'broken' },
      ])
    ).toBe('broken');
  });
});

describe('Source & data provenance integrity', () => {
  it('maps every RSS feed 1:1 to a real verified author record', () => {
    const authorById = new Map(VERIFIED_AUTHORS.map((a) => [a.id, a]));
    for (const feed of PUBLIC_RESEARCH_FEEDS) {
      const author = authorById.get(feed.authorId);
      expect(author, `Missing author record for feed ${feed.id}`).toBeDefined();
      expect(author!.slug).toBe(feed.authorSlug);
      expect(author!.firm).toBe(feed.authorFirm);
    }
  });

  it('ensures every verified pitch has an external source URL and verbatim quote', () => {
    for (const pitch of VERIFIED_PITCHES) {
      expect(pitch.canonicalUrl.startsWith('https://')).toBe(true);
      expect(pitch.canonicalUrl.includes('stockpitches.com')).toBe(false);
      expect((pitch.supportingQuote ?? '').trim().length).toBeGreaterThan(20);
    }
  });
});
