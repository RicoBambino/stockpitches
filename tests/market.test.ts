import { describe, expect, it } from 'vitest';
import { claimsOf } from '@/engine/case';
import { isAboutCompany } from '@/engine/form4-ingestor';
import { believable, insiderGroups, largestPurchases, roleWords } from '@/engine/insider-groups';
import { personName, readBuys, readIndex, tickersByCik, titled, type InsiderBuy } from '@/engine/market-scan';
import { buildAlertsForUser, settledKeys, type AlertStore, type MarketGroup } from '@/lib/inbox';
import { groupsFor } from '@/lib/market-groups';
import { completed, EMPTY_PORTFOLIO, PortfolioSchema, type Portfolio } from '@/lib/portfolio';
import type { ThesisClaim } from '@/lib/types';

const FORMS = new Set(['4']);
const form4 = (over: { code?: string; price?: string; shares?: string; owner?: string; relation?: string; note?: string; extra?: string } = {}) => `<SEC-DOCUMENT><ownershipDocument>
  <issuer><issuerCik>0001234567</issuerCik></issuer>
  <reportingOwner><reportingOwnerId><rptOwnerName>${over.owner ?? 'DOE JANE A'}</rptOwnerName></reportingOwnerId>
  <reportingOwnerRelationship>${over.relation ?? '<isOfficer>1</isOfficer><officerTitle>Chief Financial Officer</officerTitle>'}</reportingOwnerRelationship></reportingOwner>
  <nonDerivativeTable><nonDerivativeTransaction><securityTitle><value>Common Stock</value></securityTitle>
  <transactionDate><value>2026-12-10</value></transactionDate><transactionCoding><transactionCode>${over.code ?? 'P'}</transactionCode></transactionCoding>
  <transactionAmounts><transactionShares><value>${over.shares ?? '1,000'}</value></transactionShares><transactionPricePerShare><value>${over.price ?? '25.50'}</value><footnoteId id="F1"/></transactionPricePerShare>
  <transactionAcquiredDisposedCode><value>A</value></transactionAcquiredDisposedCode></transactionAmounts>
  <postTransactionAmounts><sharesOwnedFollowingTransaction><value>5,000</value></sharesOwnedFollowingTransaction></postTransactionAmounts></nonDerivativeTransaction></nonDerivativeTable>
  <footnotes><footnote id="F1">${over.note ?? 'Weighted average price.'}</footnote></footnotes>${over.extra ?? ''}</ownershipDocument>`;
const row = { filed: '2026-12-11', path: 'edgar/data/1234567/0001234567-26-000009.txt' };
const tickers = new Map([['1234567', 'ACME']]);
const read = (over: Parameters<typeof form4>[0] = {}) => readBuys(form4(over), row, tickers);

const buy = (who: string, on: string, over: Partial<InsiderBuy> = {}): InsiderBuy => ({
  id: `${who}-${on}`,
  ticker: 'ACME',
  who,
  role: 'Director',
  inside: true,
  on,
  filed: on,
  shares: 1000,
  usd: 200_000,
  addedPct: 10,
  url: 'https://www.sec.gov/x',
  ...over,
});

describe('reading every insider purchase in the market', () => {
  it('finds the wanted forms in the daily list', () => {
    const list = [
      'Form Type   Company Name            CIK         Date Filed  File Name',
      '4                ACME CORP                1234567     20261211    edgar/data/1234567/0001234567-26-000009.txt ',
      '4/A              ACME CORP                1234567     20261211    edgar/data/1234567/0001234567-26-000010.txt ',
      '8-K              ACME CORP                1234567     20261211    edgar/data/1234567/0001234567-26-000011.txt ',
    ].join('\n');
    expect(readIndex(list, FORMS)).toEqual([{ form: '4', cik: '1234567', filed: '2026-12-11', path: 'edgar/data/1234567/0001234567-26-000009.txt' }]);
  });

  it('takes the main share of a company with several', () => {
    expect(tickersByCik([['BRK-A', 'Berkshire', 1067983], ['BRK-B', 'Berkshire', 1067983]] as never).get('1067983')).toBe('BRK-A');
  });

  it('reads who bought, how much, and what that added', () => {
    expect(read()).toEqual([
      expect.objectContaining({ ticker: 'ACME', who: 'Jane A Doe', role: 'Chief Financial Officer', inside: true, on: '2026-12-10', shares: 1000, usd: 25_500, addedPct: 25 }),
    ]);
  });

  it.each([
    ['a grant', { code: 'A' }],
    ['a purchase in an offering', { note: 'Purchased in the underwritten public offering.' }],
    ['reinvested dividends', { note: 'Acquired through a dividend reinvestment plan.' }],
    ['a price in another currency', { note: 'The price is reported in Hong Kong dollars (HK$).' }],
    ['a purchase without a price', { price: '0' }],
  ])('leaves out %s', (_, over) => expect(read(over)).toEqual([]));

  it('counts every account, and calls it a first purchase only when nothing was held before', () => {
    const holding = (title: string, after: string) =>
      `<nonDerivativeHolding><securityTitle><value>${title}</value></securityTitle><postTransactionAmounts><sharesOwnedFollowingTransaction><value>${after}</value></sharesOwnedFollowingTransaction></postTransactionAmounts><ownershipNature><directOrIndirectOwnership><value>I</value></directOrIndirectOwnership><natureOfOwnership><value>By trust</value></natureOfOwnership></ownershipNature></nonDerivativeHolding>`;
    expect(read({ shares: '5,000' })[0]).toMatchObject({ addedPct: null, first: true });
    expect(read({ shares: '5,000', extra: holding('Common Stock', '45,000') })[0]).toMatchObject({ addedPct: 11.1 });
    expect(read({ shares: '5,000', extra: holding('Preferred Stock', '45,000') })[0].first).toBe(true);
    // More bought than is held afterwards does not add up, and that is not a first purchase.
    expect(read({ shares: '9,000' })[0].addedPct).toBeNull();
    expect(read({ shares: '9,000' })[0].first).toBeUndefined();
  });

  it('says when somebody is only a large shareholder, and when the order was placed long before', () => {
    expect(read({ relation: '<isTenPercentOwner>true</isTenPercentOwner>' })[0]).toMatchObject({ inside: false, role: '10% owner' });
    expect(read({ extra: '<aff10b5One>1</aff10b5One>' })[0].planned).toBe(true);
  });

  it('knows a trade in another company that is filed under the name of its owner', () => {
    expect(isAboutCompany(form4(), '0001234567')).toBe(true);
    expect(isAboutCompany(form4(), 1067983)).toBe(false);
  });

  it('writes names and titles the way people do', () => {
    expect(personName('BIGLARI SARDAR')).toBe('Sardar Biglari');
    expect(titled('FMR LLC')).toBe('FMR LLC');
    expect(roleWords('PRESIDENT AND CEO')).toBe('President and CEO');
    expect(roleWords('CEO')).toBe('CEO');
    expect(roleWords('Chairman of the Board')).toBe('Chairman of the Board');
  });
});

describe('several insiders at once', () => {
  const three = [buy('A', '2026-12-01', { usd: 100_000 }), buy('B', '2026-12-05', { shares: 900 }), buy('C', '2026-12-10', { filed: '2026-12-12', shares: 800 })];

  it('needs three people within a month', () => {
    expect(insiderGroups(three.slice(0, 2), 0)).toEqual([]);
    expect(insiderGroups([buy('A', '2026-10-01'), ...three.slice(1)], 0)).toEqual([]);
    const [group] = insiderGroups(three, 0);
    expect(group).toMatchObject({ ticker: 'ACME', known: '2026-12-12', from: '2026-12-01', to: '2026-12-10', usd: 500_000 });
    expect(group.people.map((p) => p.who)).toEqual(['B', 'C', 'A']);
  });

  it('leaves out plans, large shareholders, late reports and offerings', () => {
    expect(insiderGroups([three[0], three[1], { ...three[2], planned: true }], 0)).toEqual([]);
    expect(insiderGroups([three[0], three[1], { ...three[2], inside: false }], 0)).toEqual([]);
    expect(insiderGroups([three[0], three[1], { ...three[2], filed: '2027-02-12' }], 0)).toEqual([]);
    expect(insiderGroups(['A', 'B', 'C'].map((who) => buy(who, '2026-12-01')), 0)).toEqual([]);
  });

  it('tells readers what was known on the day it was large enough, not what came later', () => {
    const later = buy('D', '2026-12-20', { usd: 5_000_000 });
    const [group] = insiderGroups([...three, later], 500_000);
    expect(group.usd).toBe(5_500_000);
    expect(group.alert).toMatchObject({ known: '2026-12-12', usd: 500_000, to: '2026-12-10' });
    const [slow] = insiderGroups([...three, later], 1_000_000);
    expect(slow.known).toBe('2026-12-12');
    expect(slow.alert).toMatchObject({ known: '2026-12-20', usd: 5_500_000 });
    expect(insiderGroups(three, 1_000_000)[0].alert).toBeNull();
  });

  it('drops a price that is really a total', () => {
    const real = buy('A', '2026-12-01', { usd: 1_810, shares: 1000 });
    const total = buy('B', '2026-12-01', { usd: 103_885_740_000, shares: 60_000 });
    expect(believable([real, total])).toEqual([real]);
    expect(believable([buy('A', '2026-12-01', { usd: 9_000_000, shares: 100 })])).toEqual([]);
    expect(believable([buy('A', '2026-12-01', { ticker: 'BRK-A', usd: 7_000_000, shares: 10 })])).toHaveLength(1);
  });

  it('drops a purchase dated after its own filing, and does not call an old one recent', () => {
    expect(believable([buy('A', '2026-12-24', { filed: '2026-11-25' })])).toEqual([]);
    expect(largestPurchases([buy('Boss', '2024-09-25', { filed: '2026-12-23', role: 'CEO' })], 5)).toEqual([]);
  });

  it('adds up one person at the top, and no vice presidents', () => {
    const top = [buy('Boss', '2026-12-01', { role: 'CEO' }), buy('Boss', '2026-12-02', { role: 'CEO' }), buy('Vice', '2026-12-02', { role: 'Senior Vice President' })];
    expect(largestPurchases(top, 5)).toEqual([expect.objectContaining({ who: 'Boss', usd: 400_000, on: '2026-12-02' })]);
  });
});

const groups: MarketGroup[] = insiderGroups([buy('A', '2026-12-01'), buy('B', '2026-12-05', { shares: 900 }), buy('C', '2026-12-10', { shares: 800 })], 500_000).map((g) => ({
  ...g,
  companyName: 'Acme',
  companySlug: 'acme',
}));
const portfolio = (over: Partial<Portfolio> = {}): Portfolio => ({ ...EMPTY_PORTFOLIO, ...over });
const since = new Date('2026-12-01');

describe('alerts about stocks the reader does not own', () => {
  const store = { calls: [], companies: [] } as unknown as AlertStore;

  it('only for readers who asked', () => {
    expect(buildAlertsForUser(portfolio(), [], store, since, { groups })).toEqual([]);
    const [alert] = buildAlertsForUser(portfolio({ marketInsiders: true }), [], store, since, { groups });
    expect(alert).toMatchObject({ kind: 'market', ticker: 'ACME', date: '2026-12-10', title: '3 insiders bought $600K of Acme' });
  });

  it('not for a stock on the list, which has its own news', () => {
    const holding = { ticker: 'ACME', shares: null, costBasis: null, boughtOn: null, note: '', addedAt: '' };
    expect(buildAlertsForUser(portfolio({ marketInsiders: true, positions: [holding] }), [], store, since, { groups })).toEqual([]);
  });

  it('nothing from the real data without the switch, and nothing after the day asked for', () => {
    expect(groupsFor(portfolio())).toEqual([]);
    const all = groupsFor(portfolio({ marketInsiders: true }));
    expect(all.length).toBeGreaterThan(10);
    const day = all[Math.floor(all.length / 2)].alert!.known;
    const upTo = groupsFor(portfolio({ marketInsiders: true }), day);
    expect(upTo.length).toBeLessThan(all.length);
    expect(upTo.every((g) => g.alert!.known <= day)).toBe(true);
    expect(all.every((g) => g.alert!.usd >= 500_000 && g.companyName && g.usd < 2e9)).toBe(true);
  });
});

describe('following a case', () => {
  const claim = (id: string, over: Partial<ThesisClaim> = {}) =>
    ({ id, pitchId: 'p1', origin: 'engine', claimOrder: 1, statement: `Claim ${id}`, status: 'holding', latestEvidenceSummary: 'Margin is 6%.', latestFilingUrl: null, ...over }) as unknown as ThesisClaim;
  const call = { id: 'c1', ticker: 'LKQ', companySlug: 'lkq', companyName: 'LKQ', authorFirm: 'Value Blog', authorSlug: 'value-blog', pitchIds: ['p1'] };
  const store = (claims: ThesisClaim[]) => ({ calls: [call], companies: [], claims }) as unknown as AlertStore;
  const cases = [{ id: 'k1', callId: 'c1', known: ['old'], createdAt: '2026-12-05T00:00:00.000Z' }];

  it('puts what the author said first, and each statement once', () => {
    const list = claimsOf(call, [claim('b', { claimOrder: 2 }), claim('a'), claim('said', { origin: 'author' }), claim('twin', { statement: 'Claim a', claimOrder: 3 }), claim('other', { pitchId: 'p2' })]);
    expect(list.map((c) => c.id)).toEqual(['said', 'a', 'b']);
  });

  it('stays with the first post when the author writes again, so nothing is told twice', () => {
    const again = { ...call, pitchIds: ['p1', 'p2'] };
    const list = claimsOf(again, [claim('copy', { pitchId: 'p2', statement: 'Claim old', claimOrder: 0 }), claim('old')]);
    expect(list.map((c) => c.id)).toEqual(['old']);
  });

  it('keeps the figure behind our own checks for Pro, but not what the author said', () => {
    const now = store([claim('ours', { status: 'broken', latestFilingUrl: 'https://www.sec.gov/x' }), claim('said', { status: 'broken', origin: 'author', latestFilingUrl: 'https://www.sec.gov/y' })]);
    const [said, ours] = buildAlertsForUser(portfolio({ cases }), [], now, since, { freePlan: true });
    expect([said.detail, said.sourceUrl]).toEqual(['Margin is 6%.', 'https://www.sec.gov/y']);
    expect([ours.detail, ours.sourceUrl]).toEqual(['Pro shows the figure and the filing behind it.', null]);
    expect(buildAlertsForUser(portfolio({ cases }), [], now, since)[1].detail).toBe('Margin is 6%.');
  });

  it('tells the reader when a claim fails or comes true, but not what was already so', () => {
    const now = store([claim('old', { status: 'broken' }), claim('new', { status: 'broken' }), claim('done', { status: 'achieved' }), claim('open')]);
    const alerts = buildAlertsForUser(portfolio({ cases }), [], now, since);
    expect(alerts.map((a) => [a.title, a.tone])).toEqual([
      ['Value Blog on LKQ: “Claim new” no longer holds', 'negative'],
      ['Value Blog on LKQ: “Claim done” came true', 'positive'],
    ]);
    expect(buildAlertsForUser(portfolio({ cases }), [], store([claim('open')]), since)).toEqual([]);
  });

  it('forgets a failure that is over, so the next one is news again', () => {
    const p = portfolio({ cases });
    const key = 'case:k1:new:broken';
    expect(settledKeys(p, store([claim('new', { status: 'broken' })]), [key])).toEqual([]);
    expect(settledKeys(p, store([claim('new')]), [key])).toEqual([key]);
    expect(settledKeys(portfolio(), store([]), [key])).toEqual([key]);
  });

  it('keeps cases and the switch when an older tab saves', () => {
    const saved = portfolio({ cases, marketInsiders: true });
    const old = PortfolioSchema.parse(completed({ positions: [], theses: [], follows: [] }, saved));
    expect(old.cases).toEqual(cases);
    expect(old.marketInsiders).toBe(true);
  });
});
