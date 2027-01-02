import { describe, expect, it } from 'vitest';
import { buildPreview, expectedOn, previewEvent } from '@/engine/before-results';
import { basisFor, coverWords, dividendChange, paidPct, readDividend } from '@/engine/dividend';
import { buildDividendEvents, buildOwnerEvents, buildRiskEvents } from '@/engine/events';
import { firstStatement } from '@/engine/filing-notes';
import type { FinancialHistory, ReportedPeriod } from '@/engine/financial-history';
import { headlines, kindOf, readSixK } from '@/engine/foreign-notes';
import { bigOwners, readAsks, readStake, type Stake } from '@/engine/owners';
import { cameTrue, compareRisks, linkToWords, riskSection, type RiskRecord } from '@/engine/risk-factors';
import { runCheckup } from '@/lib/checkup';
import { getDividendRows } from '@/lib/dividends';
import { formatUsdM } from '@/lib/progress';
import { getOutside } from '@/lib/outside';
import { portfolioOf, type CoverageCard } from '@/lib/portfolio';
import type { Company } from '@/lib/types';
import { wordDiff } from '@/lib/word-diff';

const company = (over: Partial<Company> = {}) => ({ ticker: 'ACME', slug: 'acme', name: 'Acme', sectorSlug: 'industrials', industry: 'Machinery', secHighlights: [], ...over }) as unknown as Company;

const ENDS = ['2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'];
const history = (paid: number[], earned: number[], perShare: (number | null)[] = [], over: Partial<ReportedPeriod> = {}): FinancialHistory => ({
  basis: 'quarter',
  periods: paid.map((dividendsUsdM, i) => {
    const end = ENDS[ENDS.length - paid.length + i];
    return {
      end,
      filed: new Date(Date.parse(end) + 35 * 86_400_000).toISOString().slice(0, 10),
      revenueUsdM: 1000,
      operatingIncomeUsdM: 100,
      netIncomeUsdM: 80,
      fcfUsdM: earned[i],
      operatingCashUsdM: 200,
      dilutedSharesM: 100,
      cashUsdM: 50,
      dividendsUsdM,
      dividendPerShare: perShare[i] ?? null,
      ...over,
    } as ReportedPeriod;
  }),
});

describe('whether a dividend is covered', () => {
  it('compares twelve months of payments with twelve months of cash', () => {
    const view = readDividend(company(), history([10, 10, 10, 10], [20, 20, 20, 20]))!;
    expect(view.now).toMatchObject({ paidM: 40, earnedM: 80, status: 'covered' });
    expect(paidPct(view.now)).toBe(50);
    expect(coverWords(view, view.now)).toBe('It paid out 50% of its free cash flow');
  });

  it.each([
    [[20, 20, 20, 20], 'covered'],
    [[13, 13, 13, 13], 'thin'],
    [[9, 9, 9, 9], 'short'],
    [[-5, -5, -5, -5], 'short'],
  ])('with cash of %j a quarter it is %s', (earned, status) => {
    expect(readDividend(company(), history([10, 10, 10, 10], earned as number[]))!.now.status).toBe(status);
  });

  it('calls it a cut only when a share really gets less', () => {
    const change = (h: FinancialHistory) => dividendChange(readDividend(company(), h)!);
    const flat = Array(7).fill(60);
    const rates = (rate: (number | null)[], paid: number[]) => history(paid, flat, rate);
    expect(change(rates([0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.1], [20, 20, 20, 20, 20, 20, 10]))).toBe('cut');
    // A special payment last year, with the quarter before left open.
    expect(change(rates([0.15, null, 0.3, 0.15, 0.15, null, 0.15], [15, 15, 30, 15, 15, 15, 15]))).toBeNull();
    // Two payments declared in one quarter.
    expect(change(rates([0.12, 0.12, 0.24, null, 0.14, 0.14, 0.14], [12, 12, 12, 12, 14, 14, 14]))).toBeNull();
    // Ten shares for one: a tenth of the rate, the same total.
    expect(change(rates([1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 0.15], [15, 15, 15, 15, 15, 15, 15]))).toBeNull();
  });

  it('shows no amount for a share that does not fit the total', () => {
    expect(readDividend(company(), history([11, 11, 11, 11], [20, 20, 20, 20], [0.11, 0.22, 0.33, 0.33]))!.perShare).toBeNull();
    expect(readDividend(company(), history([11, 11, 11, 11], [20, 20, 20, 20], [0.11, 0.11, 0.11, 0.11]))!.perShare).toMatchObject({ now: 0.11, isCut: false });
  });

  it('says nothing when a report gives the dividend on preferred shares only', () => {
    expect(readDividend(company(), history([30, 30, 30, 30, 2], [40, 40, 40, 40, 40], [0.3, 0.3, 0.3, 0.3, 0.3]))).toBeNull();
  });

  it('says nothing without a dividend or without a full year', () => {
    expect(readDividend(company(), history([0, 0, 0, 0], [20, 20, 20, 20]))).toBeNull();
    expect(readDividend(company(), history([10, 10], [20, 20]))).toBeNull();
    expect(readDividend(company(), null)).toBeNull();
  });

  it('measures banks, landlords and utilities by what fits them', () => {
    expect(basisFor(company({ sectorSlug: 'financials' as never }))).toBe('net profit');
    expect(basisFor(company({ sectorSlug: 'real-estate' as never }))).toBe('operating cash flow');
    expect(basisFor(company({ sectorSlug: 'utilities' as never, industry: 'Electric Services' }))).toBe('net profit');
    expect(basisFor(company({ sectorSlug: 'utilities' as never, industry: 'Natural Gas Transmission' }))).toBe('free cash flow');
    expect(basisFor(company())).toBe('free cash flow');
  });

  it('tells an owner once when it stops being covered', () => {
    const h = history([10, 10, 10, 10, 10, 10], [20, 20, 20, 20, -30, 5]);
    const events = buildDividendEvents(company(), h, '2026-01-01');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ title: 'Acme no longer earns its dividend', tone: 'negative', date: '2026-08-04' });
  });

  it('calls it a cut only in the report that made it', () => {
    const h = history([10, 10, 10, 10, 5, 5], [30, 30, 30, 30, 30, 30], [1, 1, 1, 1, 0.5, 0.5]);
    const events = buildDividendEvents(company(), h, '2026-01-01');
    expect(events.map((e) => [e.title, e.detail])).toEqual([['Acme cut its dividend', 'It paid 0.5 a share, down from 1 a year earlier.']]);
  });

  it('does not mistake a split for a cut', () => {
    const h = history([10, 10, 10, 10, 10], [30, 30, 30, 30, 30], [1, 1, 1, 1, 0.5]);
    h.periods[4] = { ...h.periods[4], dilutedSharesM: 200 };
    expect(dividendChange(readDividend(company(), h)!)).toBeNull();
  });

  it('shows up in the checkup of an owner', () => {
    const card = (ticker: string, dividend: CoverageCard['dividend']) => ({ ticker, slug: ticker.toLowerCase(), name: ticker, calls: [], dividend }) as unknown as CoverageCard;
    const cards = new Map([['ACME', card('ACME', { status: 'short', words: 'It paid out 120% of its free cash flow', cut: false })], ['FINE', card('FINE', { status: 'covered', words: '', cut: false })]]);
    const found = runCheckup(portfolioOf(['ACME', 'FINE']), cards, '2026-12-31').findings.filter((f) => f.id === 'dividend');
    expect(found).toHaveLength(1);
    expect(found[0].stocks.map((s) => s.ticker)).toEqual(['ACME']);
  });

  it('lists real companies, the shaky ones first', () => {
    const rows = getDividendRows();
    expect(rows.length).toBeGreaterThan(100);
    expect(rows[0].status).toBe('short');
    expect(new Set(rows.map((r) => r.ticker)).size).toBe(rows.length);
    expect(rows.every((r) => r.paidPct !== 0 || r.raisedPct !== undefined)).toBe(true);
  });
});

const schedule = (pct: string, over: { name?: string; purpose?: string; cik?: string } = {}) => `<edgarSubmission><issuerCik>0000000123</issuerCik>
  <reportingPersonInfo><reportingPersonCIK>1</reportingPersonCIK><cik>0000000777</cik><reportingPersonName>${over.name ?? 'STARBOARD VALUE LP'}</reportingPersonName><percentOfClass>${pct}</percentOfClass></reportingPersonInfo>
  <dateOfEvent>12/01/2026</dateOfEvent><transactionPurpose>${over.purpose ?? ''}</transactionPurpose></edgarSubmission>`;
const filing = { id: 'a-1', filed: '2026-12-03', url: 'https://www.sec.gov/x', form: 'SCHEDULE 13D' };
const stake = (over: Partial<Stake>): Stake => ({ id: 'x', holder: '777', who: 'Starboard Value LP', active: false, pct: 6, on: '2026-12-01', filed: '2026-12-03', url: 'https://www.sec.gov/x', ...over });

describe('who owns more than 5%', () => {
  it('reads a schedule about this company and no other', () => {
    expect(readStake(schedule('6.25'), '123', filing)).toMatchObject({ who: 'Starboard Value LP', active: true, first: true, pct: 6.3, on: '2026-12-01', holder: '777' });
    expect(readStake(schedule('6.25'), '999', filing)).toBeNull();
    expect(readStake(schedule('n/a'), '123', filing)).toBeNull();
  });

  it('quotes what they did, not what they might do', () => {
    expect(readAsks('The Reporting Persons may from time to time buy or sell shares. On December 1, 2026, Starboard delivered a letter to the board urging a sale of the company.')).toBe(
      'On December 1, 2026, Starboard delivered a letter to the board urging a sale of the company.'
    );
    expect(readAsks('The Reporting Persons may nominate directors in the future and reserve the right to change their plans.')).toBeUndefined();
  });

  it('shows each holder once with the filing before', () => {
    const owners = bigOwners({ read: [], stakes: [stake({ id: '3', pct: 8 }), stake({ id: '2', pct: 6, filed: '2026-06-01' }), stake({ id: '1', holder: '9', who: 'BlackRock, Inc.', pct: 12 })] });
    expect(owners.map((o) => [o.who, o.pct, o.before, o.index])).toEqual([
      ['BlackRock, Inc.', 12, null, true],
      ['Starboard Value LP', 8, 6, false],
    ]);
  });

  it('does not show the old Vanguard next to the companies that took over its funds', () => {
    const vanguard = (id: string, pct: number, filed: string) => stake({ id, holder: '102909', who: 'The Vanguard Group', pct, filed });
    const heir = stake({ id: '9', holder: '5', who: 'Vanguard Capital Management', pct: 7.5 });
    expect(bigOwners({ read: [], stakes: [heir, vanguard('2', 0, '2026-03-26'), vanguard('1', 9.5, '2025-07-29')] }).map((o) => o.who)).toEqual(['Vanguard Capital Management']);
    expect(bigOwners({ read: [], stakes: [vanguard('1', 9.5, '2025-07-29')] })).toHaveLength(1);
  });

  it('makes news of a new, larger or smaller holder, but not of an index fund', () => {
    const titles = (...stakes: Stake[]) => buildOwnerEvents(company(), { read: [], stakes }, '2026-12-01').map((e) => e.title);
    const old = stake({ id: '0', pct: 6, filed: '2026-06-01' });
    expect(titles(stake({ first: true }))).toEqual(['Starboard Value LP now owns 6% of Acme']);
    expect(titles(stake({ id: 'b', first: true }), stake({ id: 'a', first: true }))).toEqual(['Starboard Value LP now owns 6% of Acme']);
    expect(titles(stake({ pct: 8 }), old)).toEqual(['Starboard Value LP raised its stake in Acme to 8%']);
    expect(titles(stake({ pct: 4 }), old)).toEqual(['Starboard Value LP cut its stake in Acme below 5%']);
    expect(titles(stake({ pct: 6.4 }), old)).toEqual([]);
    expect(titles(stake({ who: 'BlackRock, Inc.', first: true }))).toEqual([]);
  });
});

const filler = (n: number) =>
  Array.from({ length: n }, (_, i) => `Our business number ${i} depends on suppliers in region ${i}, and if supplier ${i} stops delivering part ${i * 7} we could lose customers and revenue in market ${i * 3}.`);

describe('what changed in the annual report', () => {
  const page = (paragraphs: string[]) =>
    `<html><body><p>Item 1A. Risk Factors</p><p>12</p><p>Item 1B. Unresolved Staff Comments</p><h2>Item 1A. Risk Factors</h2>${paragraphs.map((p) => `<p>${p}</p>`).join('')}<p>Item 1B. Unresolved Staff Comments</p><p>None.</p></body></html>`;

  it('finds the section and not the line in the table of contents', () => {
    expect(riskSection(page(filler(30)))).toEqual(filler(30));
    expect(riskSection('<p>Nothing here</p>')).toEqual([]);
  });

  it('finds what is new, what is gone and what was reworded', () => {
    const before = [...filler(40), 'A single hospital chain buys a fifth of everything that the diagnostics division makes, under a contract that ends in the spring and has no renewal clause.'];
    const now = [...filler(40), 'Tariffs announced this year raised what we pay for imported steel, and the government has said that further increases on aluminium products are planned for the summer.'];
    const change = compareRisks(now, before)!;
    expect(change.counts).toMatchObject({ added: 1, dropped: 1 });
    expect(change.added[0]).toContain('Tariffs');
    expect(change.dropped[0]).toContain('hospital chain');
    expect(compareRisks(before, before)).toMatchObject({ newPct: 0, counts: { added: 0, dropped: 0, reworded: 0 } });
    expect(compareRisks(filler(3), before)).toBeNull();
  });

  it('marks a risk that went from could to did', () => {
    const lead = 'We rely on computer systems run by outside companies to process every order that our customers place with us.';
    const before = [...filler(40), `${lead} A break-in at one of these computer systems could expose customer records and interrupt our order processing for several days.`];
    const now = [...filler(40), `${lead} A break-in at one of these computer systems has exposed customer records and interrupted our order processing for several days.`];
    const [r] = compareRisks(now, before)!.reworded;
    expect(r.happened).toBe(true);
    expect(r.was).toContain('could expose');
    expect(r.now).toContain('has exposed');
  });

  it.each([
    ['Lower rates may lead to a decline in income.', 'Lower rates have led to a decline in income.', true],
    ['We may also face operational interruptions.', 'We have faced, and may continue to face, operational interruptions.', true],
    ['These rules could have an adverse effect on us.', 'These rules have had an adverse effect on us.', true],
    // What did not happen, what had happened before, and what is about something else.
    ['Our suppliers may experience a security breach.', 'Neither we nor any of our suppliers has experienced a security breach.', false],
    ['These factors have and may continue to affect our volume.', 'These factors have affected, and may again affect, our volume.', false],
    ['On May 3, 2022, a short seller report was published about us.', 'From time to time, short seller reports have been published about us.', false],
    ['The trust may be deemed to control the company.', 'All shares of the trust have been transferred to another company.', false],
    ['Certain events can trigger a review of goodwill.', 'Goodwill is reviewed when its value has been reduced.', false],
  ])('%s / %s', (was, now, expected) => expect(cameTrue(was, now)).toBe(expected));

  it('does not take the description of the business for a list of risks', () => {
    const doc = (lines: string[]) => lines.map((l) => `<p>${l}</p>`).join('');
    const section = ['Item 1A. Risk Factors', ...filler(5), 'Item 1B. Unresolved Staff Comments'];
    expect(riskSection(doc(['Item 1A, for a discussion of the risks and uncertainties that we face', 'ITEM 1. B USINESS', ...filler(30), ...section]))).toEqual(filler(5));
    expect(riskSection(doc(['Part I, Item 1A. Risk Factors', 'Item 1. Business', ...filler(30), ...section]))).toEqual(filler(5));
  });

  it('gives up on a file that breaks every line where the page does', () => {
    const lines = filler(200).flatMap((l) => l.match(/.{1,50}(?: |$)/g)!);
    expect(riskSection(`<p>Item 1A. Risk Factors</p>${lines.map((l) => `<p>${l}</p>`).join('')}<p>Item 1B. Unresolved Staff Comments</p>`)).toEqual([]);
  });

  it('is news only when a good part of the wording is new', () => {
    const record = (newPct: number, added: number): RiskRecord => ({
      id: 'k',
      change: { now: { filed: '2026-12-01', url: 'https://www.sec.gov/n' }, before: { filed: '2025-12-01', url: '' }, newPct, added: ['Tariffs'], dropped: [], reworded: [], counts: { added, dropped: 0, reworded: 0 } },
    });
    expect(buildRiskEvents(company(), record(22, 2), '2026-11-01')).toEqual([expect.objectContaining({ title: 'Acme added 2 new risks to its annual report', tone: 'neutral' })]);
    expect(buildRiskEvents(company(), record(4, 2), '2026-11-01')).toEqual([]);
    expect(buildRiskEvents(company(), record(22, 2), '2026-12-02')).toEqual([]);
  });

  it('links to the words in the filing', () => {
    expect(linkToWords('https://www.sec.gov/n.htm', 'Tariffs announced this year raised what we pay for imported steel products')).toMatch(/^https:\/\/www\.sec\.gov\/n\.htm#:~:text=/);
  });

  it('marks the words that differ', () => {
    const { was, now } = wordDiff('We had 5 plants in Ohio', 'We had 7 plants in Ohio');
    expect(was.filter((p) => p.changed).map((p) => p.text)).toEqual(['5']);
    expect(now.filter((p) => p.changed).map((p) => p.text)).toEqual(['7']);
    expect(now.map((p) => p.text).join(' ')).toBe('We had 7 plants in Ohio');
  });
});

describe('before the results', () => {
  const reports = (...days: string[]) => company({ reports: days.map((filedAt) => ({ form: '10-Q', filedAt })) });
  const filed = ['2025-10-28', '2026-02-13', '2026-04-23', '2026-07-24', '2026-10-21'];
  const releases = ['2026-01-02', '2026-01-27', '2026-04-23', '2026-07-24', '2026-10-21'];

  it('takes the day of the numbers, not of the hint weeks before', () => {
    expect(expectedOn(reports(...filed), releases, '2027-01-10')).toBe('2027-01-26');
    // This year's hint does not mean that the numbers are out.
    expect(expectedOn(reports(...filed), [...releases, '2027-01-04'], '2027-01-10')).toBe('2027-01-26');
    expect(expectedOn(reports(...filed), [...releases, '2027-01-21'], '2027-01-22')).toBeNull();
  });

  it('does not wait for a filing whose numbers came out weeks ago', () => {
    const adobe = reports('2025-09-24', '2026-01-15', '2026-03-25', '2026-06-15', '2026-09-22');
    expect(expectedOn(adobe, ['2026-03-12', '2026-06-11', '2026-09-10', '2026-12-09'], '2026-12-31')).toBeNull();
  });

  it('does not call an old quarter the last one', () => {
    const report = { headline: 'Revenue grew 2%', end: '2025-12-31', filedAt: '2026-02-13' };
    const entries = [{ report, announced: '2026-01-27', reaction: null }] as never;
    const input = { entries, claims: [], calls: [], notes: [], dividend: null, today: '2026-04-15' };
    const known = ['2025-04-23', '2025-07-24', '2025-10-28', '2026-02-13'];
    expect(buildPreview({ ...input, company: reports(...known) })!.last).toEqual({ headline: report.headline, end: report.end });
    const later = buildPreview({ ...input, today: '2027-01-15', company: reports(...known, '2026-04-23', '2026-07-24', '2026-10-21') })!;
    expect(later.last).toBeNull();
  });

  it('expects the report a year after the same one', () => {
    const days = ['2025-02-05', '2025-05-07', '2025-08-06', '2025-11-05', '2026-02-04'];
    expect(expectedOn(company(), days, '2026-04-25')).toBe('2026-05-06');
    // Three weeks is as far ahead as it looks.
    expect(expectedOn(company(), days, '2026-04-01')).toBeNull();
    expect(expectedOn(company(), [], '2026-04-25')).toBeNull();
  });

  it('writes one note a few days ahead, and none without anything to say', () => {
    const report = { headline: 'Revenue grew 8%', end: '2025-12-31', filedAt: '2026-02-04' };
    const entries = [
      { report, announced: '2026-02-04', reaction: { stockPct: -11 } },
      { report, announced: '2025-11-05', reaction: null },
      { report, announced: '2025-08-06', reaction: null },
      { report, announced: '2025-05-07', reaction: null },
    ] as never;
    const input = { company: company(), entries, claims: [], calls: [], notes: [], dividend: null };
    const preview = buildPreview({ ...input, today: '2026-04-25' })!;
    expect(preview).toMatchObject({ on: '2026-05-06', last: { headline: report.headline, end: report.end }, moves: [{ on: '2026-02-04', stockPct: -11 }] });
    expect(previewEvent(company(), preview, '2026-05-02')).toEqual([]);
    const [event] = previewEvent(company(), preview, '2026-05-03');
    expect(event).toMatchObject({ id: 'before:ACME:2026-05-06', date: '2026-05-03', title: 'Acme should report around May 6' });
    expect(event.detail).toBe('Last time: Revenue grew 8%. The stock moved -11% around the report of Feb 4, 2026.');
    expect(previewEvent(company(), { ...preview, last: null, moves: [] }, '2026-05-03')).toEqual([]);
  });
});

describe('companies from abroad', () => {
  const submission = (cover: string, release = '') =>
    `<SEC-DOCUMENT><DOCUMENT>\n<TYPE>6-K\n<TEXT>\n<html><body><p>FORM 6-K</p><p>Report of Foreign Private Issuer</p>${cover}</body></html></TEXT></DOCUMENT>${release && `<DOCUMENT>\n<TYPE>EX-99.1\n<TEXT>\n<html><body>${release}</body></html></TEXT></DOCUMENT>`}`;

  it('takes the subject from the headline of the release', () => {
    expect(readSixK(submission('<p>EXHIBIT INDEX</p>', '<p>Acme Holdings Announces Third Quarter 2026 Financial Results</p><p>LONDON, Nov. 5, 2026. Acme today announced...</p>'))).toEqual({
      kind: 'results',
      says: 'Acme Holdings Announces Third Quarter 2026 Financial Results',
    });
  });

  it('stays quiet about paperwork', () => {
    expect(readSixK(submission('<p>Transactions in Own Shares</p>', '<p>Acme bought 10,000 of its own shares on the London market</p>'))).toBeNull();
    expect(readSixK('')).toBeNull();
    expect(headlines('<p>FORM 6-K</p><p>12</p>', 10)).toEqual([]);
  });

  it.each([
    ['JD.com Announces Proposed Offering of CNY-denominated Senior Notes', undefined],
    ['BBB Foods Inc. Announces Proposed Follow-On Offering', 'share_sale'],
    ['2026 Share Incentive Plan, as amended and/or restated from time to time', undefined],
    ['Publication of restated Regional financial results', undefined],
    ['Acme to restate previously issued financial statements', 'restated'],
    ['KRW-denominated Write-down Contingent Capital Securities', undefined],
    ['Acme announces an impairment of its mining assets', 'impairment'],
    ['LLOYDS BANKING GROUP PLC: NOTIFICATION UNDER UK LISTING RULE 6.4.9R', undefined],
    ['Acme receives notice from Nasdaq on the minimum bid price requirement', 'delisting'],
    ['Cash tender offer for outstanding 2027 3.375% Fixed Rate Notes', undefined],
    ['HSBC HOLDINGS PLC ANNOUNCES TENDER OFFER', undefined],
    ['GSK announces commencement of tender offer to acquire Nuvalent, Inc.', 'merger'],
    ['To announce related materials on acquisition of machinery and equipment', undefined],
    ['the subsidiary announced the acquisition of right-of-use asset from the Company', undefined],
    ['AstraZeneca to acquire Rhythm Pharmaceuticals', 'merger'],
    ['Impairment and result on disposals of non-current assets, net 12 (4,599) 301 (266)', undefined],
  ])('reads "%s" as %s', (title, kind) => expect(kindOf(title)).toBe(kind));

  it('writes amounts in the money of the report', () => {
    expect(formatUsdM(1_020_000, 'CNY')).toBe('CN¥1.02T');
    expect(formatUsdM(1_020)).toMatch(/^\$1\.0/);
  });

  it('has figures and warnings for a large foreign company', () => {
    const baba = getOutside('BABA')!;
    expect(baba.foreign).toBe(true);
    expect(baba.history?.currency).toBe('CNY');
    expect(baba.notes.length).toBeGreaterThan(0);
    // Dollars per share against another currency would be nonsense.
    expect(baba.company.fcfYieldPct ?? null).toBeNull();
  });
});

describe('awkward filings', () => {
  it('gets through a long signature block without starting over at every word', () => {
    const block = `${'ENERGY SERVICES OF AMERICA CORPORATION '.repeat(40)}DATE: December 17, 2026 By: /s/ Charles Crimmel`;
    const start = performance.now();
    firstStatement(block, /resign/i);
    expect(performance.now() - start).toBeLessThan(250);
  });
});
