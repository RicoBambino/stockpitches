import { describe, expect, it } from 'vitest';
import { matchCompanySafely } from '@/engine/ticker-resolver';
import {
  buildAlignedBenchmarkSeries,
  computeNextOpenReturn,
  computeOneDayChangePct,
  splitAdjustedOpen,
} from '@/engine/returns';
import {
  computeThesisHealth,
  computeValuationRatios,
  evaluateThesisClaim,
} from '@/engine/thesis-evaluator';
import { parseForm4Xml } from '@/engine/form4-ingestor';
import {
  evaluateDossierAccess,
  FREE_METER_LIMIT,
  signMeterSlugs,
  verifyMeterCookie,
} from '@/lib/meter';
import { PUBLIC_RESEARCH_FEEDS } from '@/engine/sources';
import { extractIssuerFromPost, type SecIssuer } from '@/engine/sec-universe';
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
      matchCompanySafely('Deep dive on $BE fuel cell margins', '', [bloomEnergy])?.company.ticker
    ).toBe('BE');
    expect(
      matchCompanySafely('Research note (NYSE: BE)', '', [bloomEnergy])?.company.ticker
    ).toBe('BE');
    expect(
      matchCompanySafely('Bloom Energy solid oxide backlog review', '', [bloomEnergy])?.company.ticker
    ).toBe('BE');
  });

  it('matches unambiguous tickers and company names cleanly', () => {
    expect(
      matchCompanySafely('$TPB: Can Turning Point Brands Be the Third Player?', '', [
        bloomEnergy,
        tpb,
      ])?.company.ticker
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
    // The stock beat the benchmark by 8 points (+10% against +2%), so the short lagged by those 8.
    // Subtracting the benchmark from the short's own return (-10 - 2) would count its gain twice.
    expect(res!.alphaPct).toBe(-8);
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
  it('maintains unique 1:1 author attribution and paywall flags across all 18 public feeds', () => {
    const seenAuthorIds = new Set<string>();
    const seenUrls = new Set<string>();
    for (const feed of PUBLIC_RESEARCH_FEEDS) {
      expect(seenAuthorIds.has(feed.authorId)).toBe(false);
      expect(seenUrls.has(feed.rssUrl)).toBe(false);
      seenAuthorIds.add(feed.authorId);
      seenUrls.add(feed.rssUrl);
      expect(['free', 'freemium', 'paywalled']).toContain(feed.paywallTier);
    }

    // Core seeded authors still map 1:1 to their feeds
    const feedByAuthorId = new Map(PUBLIC_RESEARCH_FEEDS.map((f) => [f.authorId, f]));
    for (const author of VERIFIED_AUTHORS) {
      const feed = feedByAuthorId.get(author.id);
      expect(feed, `Missing feed for core verified author ${author.id}`).toBeDefined();
      expect(feed!.authorSlug).toBe(author.slug);
      expect(feed!.authorFirm).toBe(author.firm);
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

describe('SEC Form 4 XML parser & valuation ratios', () => {
  it('parses open-market Form 4 purchases & sales while ignoring grants/withholdings', () => {
    const sampleXml = `
      <ownershipDocument>
        <reportingOwner>
          <reportingOwnerId><rptOwnerName>Jane Doe</rptOwnerName></reportingOwnerId>
          <reportingOwnerRelationship>
            <isOfficer>1</isOfficer>
            <officerTitle>Chief Financial Officer &amp; EVP</officerTitle>
          </reportingOwnerRelationship>
        </reportingOwner>
        <nonDerivativeTable>
          <nonDerivativeTransaction>
            <transactionDate><value>2026-12-18</value></transactionDate>
            <transactionCoding><transactionCode>P</transactionCode></transactionCoding>
            <transactionAmounts>
              <transactionShares><value>10000</value></transactionShares>
              <transactionPricePerShare><value>19.50</value><footnoteId id="F1"/></transactionPricePerShare>
            </transactionAmounts>
          </nonDerivativeTransaction>
          <nonDerivativeTransaction>
            <transactionDate><value>2026-12-18</value></transactionDate>
            <transactionCoding><transactionCode>A</transactionCode></transactionCoding>
            <transactionAmounts>
              <transactionShares><value>5000</value></transactionShares>
              <transactionPricePerShare><value>0</value></transactionPricePerShare>
            </transactionAmounts>
          </nonDerivativeTransaction>
        </nonDerivativeTable>
      </ownershipDocument>`;
    const trades = parseForm4Xml(sampleXml, 'co-lkq', '0001-26-000001', 'https://sec.gov/form4');
    expect(trades).toHaveLength(1);
    expect(trades[0].transactionType).toBe('buy');
    expect(trades[0].insiderRole).toBe('Chief Financial Officer & EVP');
    expect(trades[0].pricePerShare).toBe(19.5);
    expect(trades[0].valueUsd).toBe(195000);
  });

  it('computes accurate P/E, P/NAV, EV/EBITDA, FCF Yield, ROIC, and Net Debt/EBITDA', () => {
    const ratios = computeValuationRatios(20, 1000, {
      dilutedShares: 50_000_000, // $1,000M mcap
      operatingIncomeUsdM: 120,
      netIncomeUsdM: 100,
      ebitdaUsdM: 150,
      fcfUsdM: 80,
      cashUsdM: 100,
      totalDebtUsdM: 400, // EV = 1,300M; netDebt = 300M
      equityUsdM: 800,
    });
    expect(ratios.marketCapUsdM).toBe(1000);
    expect(ratios.enterpriseValueUsdM).toBe(1300);
    expect(ratios.peRatio).toBe(10);
    expect(ratios.priceToBook).toBe(1.25);
    expect(ratios.evEbitda).toBe(8.7);
    expect(ratios.fcfYieldPct).toBe(8);
    expect(ratios.netDebtEbitda).toBe(2);
    expect(ratios.roicPct).toBeCloseTo(8.6, 1);
  });
});

describe('HMAC-signed metered paywall', () => {
  it('verifies valid signed meter cookies and rejects tampered values', () => {
    const signed = signMeterSlugs(['lkq', 'slgn']);
    expect(verifyMeterCookie(signed)).toEqual(['lkq', 'slgn']);
    expect(verifyMeterCookie('lkq,slgn,whf|deadbeef')).toEqual([]);
    expect(verifyMeterCookie(undefined)).toEqual([]);
  });

  it('grants permanent showcase access to TPB/SNDA and enforces the free read limit on other tickers', () => {
    const allReads = Array.from({ length: FREE_METER_LIMIT }, (_, i) => `read-${i}`);
    const access = (slug: string, unlockedSlugs: string[], isPro = false) =>
      evaluateDossierAccess({ isPro, slug, unlockedSlugs }).accessMode;
    expect(access('tpb', allReads)).toBe('showcase');
    expect(access('whf', allReads.slice(1))).toBe('metered_available');
    expect(access('whf', allReads)).toBe('paywalled');
    expect(access('whf', allReads, true)).toBe('pro');
  });
});

describe('SEC universe ticker extractor (harvester safety)', () => {
  const miniUniverse = new Map<string, SecIssuer>([
    ['TPB', { ticker: 'TPB', name: 'Turning Point Brands, Inc.', cik: '0001290677' }],
    ['SLGN', { ticker: 'SLGN', name: 'Silgan Holdings Inc.', cik: '0000849869' }],
    ['SITM', { ticker: 'SITM', name: 'SiTime Corp', cik: '0001451809' }],
    ['BE', { ticker: 'BE', name: 'Bloom Energy Corp', cik: '0001664703' }],
  ]);

  it('extracts cashtags and parenthesized US tickers accurately', () => {
    expect(extractIssuerFromPost('$TPB: Nicotine Pouch Thesis', '', miniUniverse)?.issuer.ticker).toBe('TPB');
    expect(extractIssuerFromPost('Quick Value — Silgan Holdings (SLGN)', '', miniUniverse)?.issuer.ticker).toBe('SLGN');
  });

  it('ignores non-US exchange titles and English stopwords', () => {
    expect(
      extractIssuerFromPost('MegaChips Corp (TYO 6875): Owns stake in $SITM', 'Mentions $SITM stake', miniUniverse)
    ).toBeNull();
    expect(
      extractIssuerFromPost('What Could (BE) Next For Small Caps?', '', miniUniverse)
    ).toBeNull();
  });

  it('appends utm_source=stockpitches.com to publisher URLs while leaving sec.gov untouched', async () => {
    const { withReferralUtm } = await import('@/lib/format');
    expect(withReferralUtm('https://www.yetanothervalueblog.com/p/tpb')).toBe(
      'https://www.yetanothervalueblog.com/p/tpb?utm_source=stockpitches.com&utm_medium=referral'
    );
    expect(withReferralUtm('https://www.sec.gov/Archives/edgar/data/1290677/doc.htm')).toBe(
      'https://www.sec.gov/Archives/edgar/data/1290677/doc.htm'
    );
  });
});
