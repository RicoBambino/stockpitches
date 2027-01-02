import { describe, expect, it } from 'vitest';
import type { FeedEvent } from '@/engine/events';
import { gapOf, withAftermath } from '@/lib/aftermath';
import type { AlertItem, AlertStore } from '@/lib/inbox';
import { afterWords, buildMonth, defaultMonth, lastMonths, monthBefore, monthDue, monthWords } from '@/lib/month';
import { renderMonthEmail } from '@/lib/month-email';
import { portfolioOf } from '@/lib/portfolio';
import type { DailyBar } from '@/lib/types';

const event = (over: Partial<FeedEvent>): FeedEvent => ({
  id: 'e1',
  type: 'warning',
  date: '2026-11-10',
  ticker: 'LKQ',
  companyName: 'LKQ',
  companySlug: 'lkq',
  title: 'LKQ delays its report',
  detail: '',
  tone: 'negative',
  sourceUrl: 'https://www.sec.gov/x',
  ...over,
});
const store = { calls: [], companies: [{ ticker: 'LKQ' }, { ticker: 'TPB' }] } as unknown as AlertStore;
const bars = (...rows: [string, number][]) => rows.map(([date, p]) => ({ date, open: p, high: p, low: p, close: p, adjClose: p, volume: 1 })) as DailyBar[];
const prices = {
  LKQ: bars(['2026-11-10', 100], ['2026-11-11', 90], ['2026-12-30', 81]),
  SPY: bars(['2026-11-10', 100], ['2026-11-11', 100], ['2026-12-30', 102]),
};

describe('which month', () => {
  it('goes back over a year end', () => {
    expect(monthBefore('2026-01')).toBe('2025-12');
    expect(lastMonths('2026-02-11', 4)).toEqual(['2026-02', '2026-01', '2025-12', '2025-11']);
  });

  it('shows the month before in the first days, and writes only then', () => {
    expect(defaultMonth('2026-12-03')).toBe('2026-11');
    expect(defaultMonth('2026-12-04')).toBe('2026-12');
    expect(monthDue(new Date('2027-01-01T13:30:00Z'))).toBe('2026-12');
    expect(monthDue(new Date('2027-01-04T13:30:00Z'))).toBeNull();
  });
});

describe('what a month held', () => {
  const report = buildMonth(
    portfolioOf(['LKQ', 'TPB', 'SHOP.TO']),
    [event({}), event({ id: 'e2', date: '2026-12-01', title: 'Next month' }), event({ id: 'e3', date: '2026-10-31', title: 'Last month' }), event({ id: 'e4', ticker: 'AAPL', title: 'Not on the list' })],
    store,
    prices,
    '2026-11'
  );

  it('only dated news about the list, with what came after', () => {
    expect(report.items.map((i) => i.title)).toEqual(['LKQ delays its report']);
    // From the first close after the day of the news, because nobody could have had the one before.
    expect(report.items[0]).toMatchObject({ sincePct: -10, indexPct: 2 });
    expect(report.bad).toEqual({ worse: 1, better: 0 });
    expect(report.quiet).toEqual(['TPB']);
    // Silence about a stock we never read is not good news.
    expect(report.unread).toEqual(['SHOP.TO']);
    expect(monthWords(report)).toBe('1 change, 1 of them a warning');
  });

  it('counts a warning that was followed by a rise just the same', () => {
    const up = buildMonth(portfolioOf(['LKQ']), [event({})], store, { ...prices, LKQ: bars(['2026-11-11', 90], ['2026-12-30', 99]) }, '2026-11');
    expect(up.bad).toEqual({ worse: 0, better: 1 });
    expect(up.highlights).toHaveLength(1);
  });

  it('turns the tone round for a short call, and waits for an insider purchase to be public', () => {
    const item = (over: Partial<AlertItem>) => ({ key: 'k', kind: 'stock', ticker: 'LKQ', companySlug: 'lkq', title: '', detail: '', date: '2026-11-10', tone: 'positive', sourceUrl: null, ...over }) as AlertItem;
    expect(withAftermath([item({ ofShort: true })], prices)[0].tone).toBe('negative');
    expect(withAftermath([item({ type: 'insider_buying' })], prices)[0].sincePct).toBeNull();
    expect(withAftermath([item({ type: 'insider_buying', kind: 'market' })], prices)[0].sincePct).toBe(-10);
    expect(gapOf(withAftermath([item({ ticker: 'NONE' })], prices)[0])).toBeNull();
  });

  it('makes an email, or none for a quiet month', () => {
    const mail = renderMonthEmail(report, { unsubscribeUrl: 'https://stockpitches.com/leave?a=1&b=2' })!;
    expect(mail.subject).toBe('November on your stocks: 1 change, 1 of them a warning');
    expect(mail.text).toContain('Since then LKQ -10.0%, S&P 500 +2.0%.');
    // One warning is no record, so nothing is said about how often they are right.
    expect(mail.text).not.toContain('1 of 1');
    expect(afterWords({ worse: 2, better: 1 })).toBe('After 2 of 3 the stock did worse than the S&P 500, after 1 it did better.');
    expect(mail.text).toContain('Nothing to report on TPB.');
    expect(mail.html).toContain('https://stockpitches.com/leave?a=1&amp;b=2');
    expect(mail.html).not.toContain('undefined');
    expect(renderMonthEmail({ ...report, items: [], highlights: [] }, { unsubscribeUrl: 'https://stockpitches.com/leave' })).toBeNull();
  });

  it('does not call a stock quiet while something on it is still failing', () => {
    const claim = { id: 'x', pitchId: 'p1', origin: 'engine', claimOrder: 1, statement: 'Margin above 8%', status: 'broken', latestEvidenceSummary: 'Margin is 1%.', latestFilingUrl: null };
    const call = { id: 'c1', ticker: 'TPB', companySlug: 'tpb', companyName: 'Turning Point', authorFirm: 'Value Blog', authorSlug: 'vb', pitchIds: ['p1'] };
    const list = { ...portfolioOf(['LKQ', 'TPB']), cases: [{ id: 'k', callId: 'c1', known: [], createdAt: '2026-10-01T00:00:00.000Z' }] };
    const month = buildMonth(list, [event({})], { calls: [call], companies: [], claims: [claim] } as unknown as AlertStore, prices, '2026-11');
    expect(month.quiet).toEqual([]);
    expect(month.open.map((a) => a.ticker)).toEqual(['TPB']);
    expect(renderMonthEmail(month, { unsubscribeUrl: 'https://stockpitches.com/leave' })!.text).toContain('Still open');
  });

  it('escapes what companies write', () => {
    const odd = buildMonth(portfolioOf(['LKQ']), [event({ title: 'LKQ <script>alert(1)</script>' })], store, {}, '2026-11');
    expect(renderMonthEmail(odd, { unsubscribeUrl: 'https://stockpitches.com/leave' })!.html).not.toContain('<script>');
  });
});
