import { describe, expect, it } from 'vitest';
import { buildFilingEvents, eventPath, NOTE_TITLES } from '@/engine/events';
import {
  dropRepeats,
  firstStatement,
  itemText,
  notableFilings,
  readFiling,
  noticeGap,
  readOffering,
  sentences,
  shorten,
  type FilingNote,
  type FilingRow,
} from '@/engine/filing-notes';
import type { FinancialHistory } from '@/engine/financial-history';
import { toIssuer } from '@/engine/listed';
import { announcedOn, latestReport, reaction, reportAt, reportsSince } from '@/engine/results-report';
import { chooseWider, widerCompany, type WiderRecord } from '@/engine/wider';
import { runCheckup } from '@/lib/checkup';
import { getListed, getOutside, nameOfListed, openMany, outsideCard, searchListed } from '@/lib/outside';
import { portfolioOf } from '@/lib/portfolio';
import { buildReplay } from '@/lib/replay';
import { getAllCompanies, getEvents, getLatestResults, getLiveStore, getNotes, getResults } from '@/lib/repository';
import type { DailyBar } from '@/lib/types';

const row = (over: Partial<FilingRow> = {}): FilingRow => ({
  form: '8-K',
  filedAt: '2026-11-03',
  accession: '0000000000-26-000001',
  url: 'https://www.sec.gov/x',
  items: ['4.02'],
  ...over,
});
const page = (item: string, title: string, body: string) => `<html><body><p>Item ${item}</p><p>${title}</p><p>${body}</p><p>SIGNATURES</p></body></html>`;

describe('reading filings between reports', () => {
  it('takes the subject from the numbered heading and the words from the company', () => {
    const [note] = readFiling(
      row(),
      '1',
      page('4.02', 'Non-Reliance on Previously Issued Financial Statements or a Related Audit Report or Completed Interim Review.', 'On November 1, 2026, the Audit Committee of Acme Inc. (the “Company”) concluded that the 2025 statements should no longer be relied upon. More follows.')
    );
    expect(note.kind).toBe('restated');
    expect(note.says).toBe('On November 1, 2026, the Audit Committee of Acme Inc. concluded that the 2025 statements should no longer be relied upon.');
  });

  it('stays quiet about routine filings', () => {
    const board = page('5.02', 'Departure of Directors or Certain Officers; Election of Directors.', 'On May 1, 2026, shareholders approved the amended equity incentive plan for employees of the company.');
    expect(readFiling(row({ items: ['5.02'] }), '1', board)).toEqual([]);
    const moved = page('3.01', 'Notice of Delisting or Failure to Satisfy a Continued Listing Rule or Standard; Transfer of Listing.', 'The Company will move its listing to the Nasdaq Global Select Market on May 1, 2026 to save costs.');
    expect(readFiling(row({ items: ['3.01'] }), '1', moved)).toEqual([]);
  });

  it('counts an officer leaving, and separates the board from the top', () => {
    const officer = page('5.02', 'Departure of Directors or Certain Officers.', 'On May 1, 2026, Jordan Lee resigned as Chief Financial Officer of the Company, effective June 1, 2026.');
    expect(readFiling(row({ items: ['5.02'] }), '1', officer)[0].kind).toBe('leadership');
    const director = page('5.02', 'Departure of Directors or Certain Officers.', 'On May 1, 2026, Jordan Lee resigned from the Board as a director of the Company, effective June 1, 2026.');
    expect(readFiling(row({ items: ['5.02'] }), '1', director)[0].kind).toBe('board');
  });

  it('tells a share sale from a bond sale and from insiders selling theirs', () => {
    const top = (what: string, more = '') => `PROSPECTUS SUPPLEMENT (To prospectus dated May 1, 2026) Acme Inc. ${what} ${more}`;
    expect(readOffering(top('$160,000,000 Common Stock', 'We may sell these at-the-market from time to time.'))).toMatchObject({ kind: 'share_sale', amount: '$160 million' });
    expect(readOffering(top('$500,000,000 5.25% Senior Notes due 2036 common stock'))).toBeNull();
    expect(readOffering(top('10,000,000 Shares Common Stock', 'The selling stockholders are offering these shares.'))).toBeNull();
    expect(readOffering(top('10,000,000 Shares Common Stock', 'The selling stockholders are offering these shares. No shares are being sold by us.'))).toBeNull();
    const ours = 'We are offering 10,000,000 shares of common stock, no par value.';
    expect(readOffering(top('10,000,000 Shares Common Stock', `${ours} TABLE OF CONTENTS Selling Stockholders 14 Experts 15`))).toMatchObject({ amount: '10 million shares' });
  });

  it('does not warn about the shares a company goes public with', () => {
    const cover = 'PROSPECTUS 10,000,000 Shares Common Stock Acme Inc. We are offering 10,000,000 shares. Prior to this offering, there has been no public market for our common stock.';
    expect(readOffering(cover)).toBeNull();
  });

  it('counts only the company’s own part when holders sell along', () => {
    const cover = 'PROSPECTUS SUPPLEMENT Acme Inc. 13,304,174 Class A Common Shares We are offering 700,000 of our Class A common shares. The selling shareholders are offering an additional 12,604,174 shares.';
    expect(readOffering(cover)).toMatchObject({ amount: '700,000 shares', says: expect.stringContaining('Some of its shareholders') });
  });

  it('does not warn when a listing problem is over', () => {
    const title = 'Notice of Delisting or Failure to Satisfy a Continued Listing Rule or Standard; Transfer of Listing.';
    const read = (text: string) => readFiling(row({ items: ['3.01'] }), '1', page('3.01', title, text));
    const was = 'As previously reported, on March 1, 2026 Acme Inc. received a notice that it was not in compliance with the minimum bid price rule.';
    expect(read(`${was} On May 1, 2026, Nasdaq notified the Company that it has regained compliance with the rule.`)).toEqual([]);
    expect(read(`${was} If the price closes above $1.00 for ten days, Nasdaq will confirm that the Company has regained compliance.`)).toHaveLength(1);
  });

  it('does not call notes shares', () => {
    const title = (says: string) => NOTE_TITLES.private_sale('Acme', { form: '8-K', says });
    expect(title('On May 1, 2026, Acme issued $1,000,000,000 aggregate principal amount of its 0.50% Convertible Senior Notes due 2031.')).toMatch(/notes/);
    expect(title('Acme issued 1,000,000 shares of common stock in exchange for $12 million aggregate principal amount of its notes.')).toMatch(/issued shares/);
    expect(title('Acme sold 2,000,000 shares of common stock to an investor.')).toMatch(/issued shares/);
  });

  it('says when a company reports its news in other ways', () => {
    const read = { notes: [], read: ['1'] };
    expect(noticeGap(read, '10-Q')).toBeNull();
    expect(noticeGap(read, '20-F')).toBe('none');
    expect(noticeGap({ notes: [], read: [] }, '10-Q')).toBe('none');
    expect(noticeGap({ ...read, unread: 2 }, '10-Q')).toBe('part');
  });

  it('finds nothing on an empty page', () => {
    expect(readOffering('')).toBeNull();
  });

  it('drops a title that ran into the sentence, and a title on its own', () => {
    expect(firstStatement('Executive Transitions On April 7, 2026, Acme Corp. announced that its finance chief will step down.')).toBe(
      'On April 7, 2026, Acme Corp. announced that its finance chief will step down.'
    );
    expect(firstStatement('On April 7, 2026, The Acme Company of America announced that its finance chief will step down.')).toMatch(/^On April 7/);
    expect(firstStatement('(d) and (e) On May 1, 2026, the board of Acme Corp. appointed a new finance chief.')).toMatch(/^On May 1/);
    expect(firstStatement('Dismissal of Previous Independent Registered Public Accounting Firm.')).toBeNull();
    expect(firstStatement('On May 1, 2026, two directors left the board of directors of Acme Holdings, Inc..')).toMatch(/Inc\.$/);
  });

  it('does not split names or cut numbers in half', () => {
    expect(sentences('Warner Bros. Discovery and Acme Inc. agreed. It closes in U.S. markets soon.')).toHaveLength(2);
    expect(shorten(`${'word '.repeat(70)}end`).endsWith('…')).toBe(true);
    expect(firstStatement('See below. The information in Item 1.01 is incorporated by reference into this Item in full.')).toBeNull();
    expect(itemText('Item 9.01 Financial Statements and Exhibits', '4.02')).toBe('');
  });

  it('keeps one notice when a share sale is filed twice', () => {
    const sale = (id: string, filedAt: string) => ({ id, kind: 'share_sale', filedAt, form: '424B5', url: '', says: null }) as FilingNote;
    const kept = dropRepeats([sale('final', '2026-08-12'), sale('proposed', '2026-08-10'), sale('older', '2026-03-01')]);
    expect(kept.map((n) => n.id)).toEqual(['final', 'older']);
  });

  it('only opens the forms that can hold news', () => {
    const recent = {
      form: ['8-K', '8-K', '10-Q', 'NT 10-Q', '8-K'],
      filingDate: ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2024-01-01'],
      accessionNumber: ['a', 'b', 'c', 'd', 'e'],
      primaryDocument: ['a.htm', 'b.htm', 'c.htm', 'd.htm', 'e.htm'],
      items: ['4.01,9.01', '7.01,9.01', '', '', '4.01'],
    };
    expect(notableFilings('1', recent as never, '2026-01-01').map((r) => r.accession)).toEqual(['a', 'd']);
  });
});

const quarter = (end: string, filed: string, revenue: number, income: number, shares = 100) => ({
  end,
  filed,
  revenueUsdM: revenue,
  operatingIncomeUsdM: income,
  netIncomeUsdM: income,
  operatingCashFlowUsdM: income,
  capexUsdM: 0,
  dilutedSharesM: shares,
});
const ends = ['2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'];
const history = (incomes: number[], growth = 1.1): FinancialHistory =>
  ({
    basis: 'quarter',
    periods: ends.map((end, i) => quarter(end, end.replace(/-\d\d$/, '-28').replace('-03-', '-04-').replace('-06-', '-07-').replace('-09-', '-10-'), i < 4 ? 100 : 100 * growth, incomes[i])),
  }) as unknown as FinancialHistory;

describe('what a report changed', () => {
  it('names a check that crosses its line, and only then', () => {
    const h = history([10, 10, 10, 10, 10, 10, -30]);
    const report = latestReport(h)!;
    expect(report.end).toBe('2026-09-30');
    expect(report.flipped.map((f) => [f.id, f.after])).toEqual([['margin', 'fail']]);
    expect(reportAt(h, 5)!.flipped).toEqual([]);
  });

  it('leaves growth and margin out for lenders', () => {
    expect(reportAt(history([10, 10, 10, 10, 10, 10, -30]), 6, true)!.checks.map((c) => c.id)).toEqual(['shares']);
  });

  it('lists the reports of the past year, newest first', () => {
    const list = reportsSince(history([10, 10, 10, 10, 10, 10, 10]), '2026-01-01');
    expect(list[0].end).toBe('2026-09-30');
    expect(list.every((r, i) => i === 0 || r.filedAt <= list[i - 1].filedAt)).toBe(true);
  });

  it('does not report last year’s quarter that first shows up beside this year’s', () => {
    const h = history([10, 10, 10, 10, 10, 10, 10]);
    h.periods[2] = { ...h.periods[2], filed: h.periods[6].filed };
    expect(reportsSince(h, '2026-10-01').map((r) => r.end)).toEqual(['2026-09-30']);
  });

  it('dates the news by the last release before the report, not by an early hint', () => {
    const report = latestReport(history([10, 10, 10, 10, 10, 10, 10]))!;
    const on = (day: string) => ({ id: day, kind: 'results', filedAt: `2026-10-${day}`, form: '8-K', url: '', says: null }) as FilingNote;
    expect(announcedOn(report, [on('27'), on('02')])).toBe('2026-10-27');
  });

  it('dates the news by the press release and measures from the close before it', () => {
    const report = latestReport(history([10, 10, 10, 10, 10, 10, 10]))!;
    const day = report.filedAt.replace('-28', '-26');
    const release = { id: 'r', kind: 'results', filedAt: day, form: '8-K', url: '', says: null } as FilingNote;
    expect(announcedOn(report, [release])).toBe(day);
    const bar = (date: string, close: number) => ({ date, open: close, high: close, low: close, close, adjClose: close, volume: 1 }) as DailyBar;
    const moved = reaction([bar('2026-10-01', 100), bar('2026-10-02', 95), bar('2026-10-05', 90)], [], '2026-10-02');
    expect(moved).toMatchObject({ from: '2026-10-01', to: '2026-10-05', stockPct: -10, indexPct: null });
  });

  it('gives every company in the store a consistent record', () => {
    for (const c of getAllCompanies()) {
      const results = getResults(c);
      expect(new Set(results.map((r) => r.report.end)).size).toBe(results.length);
      for (const r of results) expect(r.announced <= r.report.filedAt).toBe(true);
      expect(new Set(getNotes(c.ticker).map((n) => n.id)).size).toBe(getNotes(c.ticker).length);
    }
    expect(getLatestResults().length).toBeGreaterThan(50);
  });
});

const record = (over: Partial<WiderRecord> = {}): WiderRecord =>
  ({ ticker: 'BRK-B', name: 'Berkshire Hathaway Inc', cik: '0001067983', reported: null, trades: [], notes: { notes: [], read: [] }, readAt: '2026-12-01T00:00:00Z', ...over }) as WiderRecord;

describe('stocks nobody has pitched', () => {
  it('never shows a price it does not have', () => {
    const c = widerCompany(record());
    expect([c.currentPrice, c.marketCapUsdM, c.peRatio, c.fcfYieldPct]).toEqual([0, 0, null, null]);
    expect(c.pitchCount).toBe(0);
  });

  it('reads the largest companies first and skips those we already follow', () => {
    const issuers = [toIssuer(['AAA', 'A Inc', 1]), toIssuer(['BBB', 'B Inc', 2]), toIssuer(['CCC', 'C Inc', 3])];
    expect(chooseWider(issuers, new Set(['BBB'])).map((i) => i.ticker)).toEqual(['AAA', 'CCC']);
  });

  it('knows Apple but leaves pitched companies to their own page', () => {
    expect(getListed().size).toBeGreaterThan(5000);
    expect(nameOfListed('aapl')).toMatch(/Apple/);
    expect(getOutside('aapl')?.company.ticker).toBe('AAPL');
    expect(getOutside(getAllCompanies()[0].ticker)).toBeNull();
    expect(nameOfListed('ZZZZQ')).toBeNull();
  });

  it('finds the same share however its class is written', async () => {
    const { stocks, waiting } = await openMany(['BRK.B', 'ZZZZQ']);
    expect(stocks.get('BRK.B')?.company.name).toMatch(/Berkshire/);
    expect(waiting).toEqual([]);
    expect(outsideCard(stocks.get('BRK.B')!, 'BRK.B')).toMatchObject({ ticker: 'BRK.B', outside: true, calls: [] });
  });

  it('puts an exact ticker first in search and lists a company once', () => {
    expect(searchListed('aapl')[0].ticker).toBe('AAPL');
    expect(searchListed('microsoft')[0].ticker).toBe('MSFT');
    const names = searchListed('alphabet').map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('weighs a stock without a price by what the reader paid', () => {
    const apple = outsideCard(getOutside('AAPL')!);
    const portfolio = portfolioOf(['AAPL']);
    portfolio.positions[0] = { ...portfolio.positions[0], shares: 2, costBasis: 50 };
    const { byMoney, holdings } = runCheckup(portfolio, new Map([['AAPL', apple]]), '2026-12-31');
    expect([byMoney, holdings[0].pct]).toEqual([true, 100]);
  });
});

describe('the changes that go into alerts', () => {
  it('sends a warning to the news on the stock page and results to the report', () => {
    expect(eventPath({ companySlug: 'aapl', type: 'warning' })).toBe('/stocks/aapl#news');
    expect(eventPath({ companySlug: 'aapl', type: 'results' })).toBe('/stocks/aapl#results');
    expect(eventPath({ companySlug: 'aapl' })).toBe('/stocks/aapl');
  });

  it('does not announce the same quarter twice', () => {
    const company = widerCompany(record());
    const h = history([10, 10, 10, 10, 10, 10, 10]);
    const release = { id: 'x:results', kind: 'results', filedAt: '2026-10-26', form: '8-K', url: '', says: null } as FilingNote;
    const events = buildFilingEvents(company, h, [release], '2026-10-01');
    expect(events.filter((e) => e.type === 'results')).toHaveLength(1);
    const alone = buildFilingEvents(company, h, [{ ...release, filedAt: '2026-12-20' }], '2026-12-01');
    expect(alone).toHaveLength(1);
  });

  it('gives every event its own id and a day in the past', () => {
    const events = getEvents();
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
    const today = getLiveStore().lastUpdatedAt.slice(0, 10);
    expect(events.filter((e) => e.date > today)).toEqual([]);
  });
});

describe('what we would have told you', () => {
  const bar = (date: string, close: number) => ({ date, open: close, high: close, low: close, close, adjClose: close, volume: 1 }) as DailyBar;
  const event = (id: string, date: string, tone: 'negative' | 'positive', type: 'warning' | 'insider_buying' = 'warning') => ({
    id,
    type,
    date,
    ticker: 'AAA',
    companySlug: 'aaa',
    companyName: 'A Inc',
    title: id,
    detail: '',
    tone,
    sourceUrl: null,
  });
  const store = { companies: [], calls: [] };
  const prices = {
    AAA: [bar('2026-06-01', 100), bar('2026-06-02', 90), bar('2026-06-08', 95), bar('2026-12-30', 45)],
    SPY: [bar('2026-06-01', 100), bar('2026-06-02', 100), bar('2026-06-08', 100), bar('2026-12-30', 110)],
  };

  it('measures from the first close after the alert, not from the day itself', () => {
    const { items, bad } = buildReplay(['AAA'], [event('w', '2026-06-01', 'negative')], store, prices, '2026-12-31T00:00:00Z');
    expect(items[0]).toMatchObject({ sincePct: -50, indexPct: 10 });
    expect(bad).toEqual({ worse: 1, better: 0 });
  });

  it('reads a short that goes wrong as good news for an owner', () => {
    const { items, bad, good } = buildReplay(['AAA'], [{ ...event('m', '2026-06-01', 'negative'), ofShort: true }], store, prices, '2026-12-31T00:00:00Z');
    expect(items[0].tone).toBe('positive');
    expect([bad, good]).toEqual([{ worse: 0, better: 0 }, { worse: 1, better: 0 }]);
  });

  it('waits until an insider purchase could have been public', () => {
    const { items } = buildReplay(['AAA'], [event('i', '2026-06-01', 'positive', 'insider_buying')], store, prices, '2026-12-31T00:00:00Z');
    expect(items[0].sincePct).toBe(-52.6);
  });

  it('leaves out other stocks, older alerts and moves it cannot measure', () => {
    const old = event('old', '2025-01-01', 'negative');
    const fresh = event('fresh', '2026-12-30', 'negative');
    const { items, bad } = buildReplay(['AAA'], [old, fresh, { ...event('b', '2026-06-01', 'negative'), ticker: 'BBB' }], store, prices, '2026-12-31T00:00:00Z');
    expect(items.map((i) => [i.key, i.sincePct])).toEqual([['fresh', null]]);
    expect(bad).toEqual({ worse: 0, better: 0 });
  });
});
