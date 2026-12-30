import { describe, expect, it } from 'vitest';
import type { EventType, FeedEvent } from '@/engine/events';
import type { Setup } from '@/engine/setups';
import {
  alertsSince,
  buildAlertsForUser,
  renderAlertEmail,
  settledThesisKeys,
  thesisKey,
  type AlertStore,
} from '@/lib/alerts';
import { buildDigest, digestHasNews, renderDigest } from '@/lib/digest';
import { esc, oneLine, safeHref } from '@/lib/email/layout';
import { renderConfirmation, renderTrialEnding } from '@/lib/email/templates';
import { unsubscribeUrl } from '@/lib/email/unsubscribe';
import { EMPTY_PORTFOLIO, type Portfolio, type UserThesis } from '@/lib/portfolio';

const NOW = new Date('2026-12-27T15:00:00Z');
const LEAVE = 'https://stockpitches.com/leave?a=1&b=2';

const event = (over: Partial<FeedEvent> = {}): FeedEvent => ({
  id: 'call:c1',
  type: 'new_call' as EventType,
  date: '2026-12-24',
  ticker: 'LKQ',
  companyName: 'LKQ',
  companySlug: 'lkq',
  title: 'Value Blog pitched LKQ',
  detail: 'A cheap distributor',
  tone: 'neutral',
  sourceUrl: 'https://blog.test/lkq',
  ...over,
});

const store = (operatingMarginPct: number | null = 6.1) =>
  ({
    calls: [{ id: 'c1', authorSlug: 'value-blog' }],
    companies: [{ ticker: 'LKQ', slug: 'lkq', name: 'LKQ', operatingMarginPct }],
  }) as unknown as AlertStore;

const thesis = (over: Partial<UserThesis> = {}): UserThesis => ({
  id: 't1',
  ticker: 'LKQ',
  metric: 'operatingMarginPct',
  operator: '>=',
  target: 8,
  note: '',
  createdAt: '2026-12-01T00:00:00Z',
  ...over,
});

const portfolio = (over: Partial<Portfolio> = {}): Portfolio => ({ ...EMPTY_PORTFOLIO, ...over });
const holding = (ticker: string) => ({ ticker, shares: null, costBasis: null, note: '', addedAt: '2026-12-01' });
const WEEK_AGO = alertsSince(NOW, null);

describe('which alerts a reader gets', () => {
  it('states the fact of a failing check', () => {
    const [alert] = buildAlertsForUser(portfolio({ theses: [thesis()] }), [], store(), WEEK_AGO);
    expect(`${alert.title}. ${alert.detail}`).toBe(
      'LKQ now fails your check: operating margin at least 8%. Latest filing says 6.1%.'
    );
    expect(buildAlertsForUser(portfolio({ theses: [thesis()] }), [], store(9), WEEK_AGO)).toEqual([]);
    expect(buildAlertsForUser(portfolio({ theses: [thesis()] }), [], store(null), WEEK_AGO)).toEqual([]);
  });

  it('keeps one key while a check goes on failing, and a new one when the rule changes', () => {
    const key = (margin: number) => buildAlertsForUser(portfolio({ theses: [thesis()] }), [], store(margin), WEEK_AGO)[0].key;
    expect(key(6.1)).toBe(key(5.2));
    expect(thesisKey(thesis({ target: 7 }))).not.toBe(thesisKey(thesis()));
  });

  it('forgets a check once it recovers or changes, but not when the figure is missing', () => {
    const mine = portfolio({ theses: [thesis()] });
    const sent = [thesisKey(thesis()), 'call:c1'];
    expect(settledThesisKeys(mine, store(6.1), sent)).toEqual([]);
    expect(settledThesisKeys(mine, store(null), sent)).toEqual([]);
    expect(settledThesisKeys(mine, store(9), sent)).toEqual([sent[0]]);
    expect(settledThesisKeys(portfolio(), store(6.1), sent)).toEqual([sent[0]]);
  });

  it('covers held stocks and followed authors, once each', () => {
    const held = portfolio({ positions: [holding('lkq')] });
    const both = portfolio({ positions: [holding('LKQ')], follows: ['value-blog'] });
    expect(buildAlertsForUser(held, [event()], store(), WEEK_AGO).map((a) => a.kind)).toEqual(['stock']);
    expect(buildAlertsForUser(portfolio({ follows: ['value-blog'] }), [event()], store(), WEEK_AGO)[0].kind).toBe('author');
    expect(buildAlertsForUser(both, [event(), event()], store(), WEEK_AGO)).toHaveLength(1);
    expect(buildAlertsForUser(portfolio({ follows: ['someone-else'] }), [event()], store(), WEEK_AGO)).toEqual([]);
  });

  it('looks back a week at most, and never before alerts were switched on', () => {
    expect(alertsSince(NOW, null).toISOString()).toBe('2026-12-20T15:00:00.000Z');
    expect(alertsSince(NOW, '2026-12-01T00:00:00Z').toISOString()).toBe('2026-12-20T15:00:00.000Z');
    const since = alertsSince(NOW, '2026-12-25T08:00:00Z');
    const held = portfolio({ positions: [holding('LKQ')] });
    expect(buildAlertsForUser(held, [event()], store(), since)).toEqual([]);
    expect(buildAlertsForUser(held, [event({ date: '2026-12-25' })], store(), since)).toHaveLength(1);
  });
});

const NASTY = '<img src=x onerror=alert(1)> "A" & \'B\'\r\nBcc: x@y.co';

describe('emails', () => {
  const held = portfolio({ positions: [holding('LKQ')] });
  const alerts = buildAlertsForUser(
    held,
    [event({ title: NASTY, detail: NASTY, sourceUrl: 'javascript:alert(1)' })],
    store(),
    WEEK_AGO
  );

  it('escapes what comes from other people', () => {
    expect(esc(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
    expect(safeHref('javascript:alert(1)')).toMatch(/^https:/);
    expect(oneLine('a\r\nb\u202ec')).toBe('a bc');
    const { subject, html } = renderAlertEmail(alerts, { unsubscribeUrl: LEAVE });
    expect(subject).not.toMatch(/[\r\n]/);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('&lt;img src=x');
    const digest = renderDigest(buildDigest([event({ title: NASTY, detail: NASTY })], [], NOW), {
      unsubscribeUrl: LEAVE,
      postalAddress: '1 <b>Main</b> Street',
      personal: alerts,
    });
    expect(digest.html).not.toMatch(/<img|<b>Main/);
    expect(digest.subject).not.toMatch(/[\r\n]/);
  });

  it('always carry a way out, a plain text version and calm wording', () => {
    const footer = { unsubscribeUrl: LEAVE, postalAddress: '1 Main Street' };
    const all = [
      renderAlertEmail(buildAlertsForUser(portfolio({ theses: [thesis()] }), [], store(), WEEK_AGO), footer),
      renderDigest(buildDigest([event()], [], NOW), footer),
    ];
    for (const mail of all) {
      expect(mail.html).toContain('https://stockpitches.com/leave?a=1&amp;b=2');
      expect(mail.text).toContain(LEAVE);
      expect(mail.html).toContain('1 Main Street');
      expect(mail.text).not.toMatch(/<[a-z]/i);
    }
    const letters = [
      ...all,
      renderConfirmation({ confirmUrl: LEAVE }),
      renderTrialEnding({ endsOn: 'Jan 13, 2027', hasCard: false, price: '$99 a year' }),
      renderTrialEnding({ endsOn: 'Jan 13, 2027', hasCard: true, price: '$99 a year' }),
    ];
    for (const { subject, text } of letters) expect(subject + text).not.toMatch(/[—!]|\b(buy|sell) (now|this)\b/i);
  });

  it('says plainly whether a trial turns into a charge', () => {
    const mail = (hasCard: boolean) => renderTrialEnding({ endsOn: 'Jan 13, 2027', hasCard, price: '$99 a year' });
    expect(mail(true).subject).toBe('Your trial ends on Jan 13, 2027, then $99 a year');
    expect(mail(false).text).toContain('nothing will be charged');
  });

  it('keeps a long list short and says so', () => {
    const many = Array.from({ length: 30 }, (_, i) => event({ id: `call:${i}`, title: `Item ${i}` }));
    const mail = renderAlertEmail(buildAlertsForUser(held, many, store(), WEEK_AGO), { unsubscribeUrl: LEAVE });
    expect(mail.text).toContain('10 more are waiting on your portfolio page.');
    expect(mail.subject).toBe('30 updates: LKQ');
  });

  it('builds unsubscribe links that name the list', () => {
    expect(unsubscribeUrl('alerts', 'abc')).toMatch(/\/api\/newsletter\/unsubscribe\?list=alerts&token=abc$/);
  });
});

describe('weekly brief', () => {
  const setup = (id: string, ticker: string) =>
    ({ id, title: `Setup ${id}`, rows: [{ ticker, companyName: ticker, companySlug: ticker.toLowerCase(), why: 'Because' }] }) as unknown as Setup;

  it('covers the seven whole days before it is sent', () => {
    const days = ['2026-12-19', '2026-12-20', '2026-12-26', '2026-12-27'].map((date) => event({ id: date, date }));
    const content = buildDigest(days, [], NOW);
    expect([content.from, content.to]).toEqual(['2026-12-20', '2026-12-26']);
    expect(content.events.map((e) => e.date)).toEqual(['2026-12-20', '2026-12-26']);
  });

  it('shows one row from each of two setups, and moves on every week', () => {
    const setups = [setup('a', 'AAA'), setup('b', 'BBB'), setup('c', 'CCC'), { ...setup('d', 'DDD'), rows: [] }];
    const titles = (now: Date) => buildDigest([], setups, now).picks.map((p) => p.setupTitle);
    expect(titles(NOW)).toHaveLength(2);
    expect(titles(new Date(NOW.getTime() + 7 * 86_400_000))).not.toEqual(titles(NOW));
  });

  it('is skipped when nothing is new', () => {
    const quiet = buildDigest([], [setup('a', 'AAA')], NOW);
    const checks = buildAlertsForUser(portfolio({ theses: [thesis()] }), [], store(), WEEK_AGO);
    expect(digestHasNews(quiet)).toBe(false);
    expect(digestHasNews(quiet, checks)).toBe(false);
    expect(digestHasNews(buildDigest([event()], [], NOW))).toBe(true);
  });

  it("puts a Pro reader's own stocks first and does not repeat them", () => {
    const events = [event({ id: 'other', ticker: 'MELI', title: 'Someone pitched MELI' }), event()];
    const personal = buildAlertsForUser(portfolio({ positions: [holding('LKQ')] }), events, store(), WEEK_AGO);
    const { subject, text } = renderDigest(buildDigest(events, [], NOW), { unsubscribeUrl: LEAVE, postalAddress: 'x', personal });
    expect(subject).toBe('Your week: LKQ');
    expect(text.indexOf('pitched LKQ')).toBeLessThan(text.indexOf('pitched MELI'));
    expect(text.match(/pitched LKQ/g)).toHaveLength(1);
  });
});
