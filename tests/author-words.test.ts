import { describe, expect, it } from 'vitest';
import { AUTHOR_WORDS, type AuthorWords } from '@/data/author-words';
import { gradeAuthorClaims, isQuoted, keepProven, placeTargets, readTargets, type Evidence } from '@/engine/author-words';
import { buildStandardClaims } from '@/engine/run-pipeline';
import { buildCalendar } from '@/engine/calendar';
import { getCalls, getLiveStore, getSaid } from '@/lib/repository';
import type { Company, DailyBar, Pitch } from '@/lib/types';

const pitch = { id: 'p1', companyId: 'c1', publishedAt: '2026-05-01T12:00:00Z' } as Pitch;
const evidence = (over: Partial<Evidence> = {}): Evidence =>
  ({
    company: { revenueGrowthYoyPct: 4, operatingMarginPct: 6, netDebtEbitda: 2 } as Company,
    history: null,
    notes: [],
    filing: { url: 'https://www.sec.gov/x', date: '2026-08-01' },
    isStale: false,
    asOf: '2026-12-31T00:00:00Z',
    ...over,
  }) as Evidence;
const grade = (claim: NonNullable<AuthorWords['claims']>[number], e = evidence()) =>
  gradeAuthorClaims(pitch, { claims: [claim] }, e)[0];
const bar = (date: string, high: number, low: number, adj = 1): DailyBar =>
  ({ date, open: low, high, low, close: low, adjClose: low * adj, volume: 1 }) as DailyBar;

describe('grading what an author said', () => {
  const growth = {
    says: 'Grows 7%',
    quote: 'grow 7%',
    test: { kind: 'figure', figure: 'revenue_growth', op: '>=', value: 7 },
  } as const;

  it('fails a claim about today that the filings contradict', () => {
    const c = grade(growth);
    expect(c.status).toBe('broken');
    expect(c.origin).toBe('author');
    expect(c.quote).toBe('grow 7%');
  });

  it('keeps a goal waiting until its date, then grades it', () => {
    expect(grade({ ...growth, by: '2028-12-31' }).status).toBe('unresolved');
    expect(grade({ ...growth, by: '2026-12-01' }).status).toBe('broken');
  });

  it('does not grade on figures that are out of date', () => {
    expect(grade(growth, evidence({ isStale: true })).status).toBe('unresolved');
  });

  it('says when a report was already out', () => {
    const c = grade(growth, evidence({ filing: { url: 'https://www.sec.gov/x', date: '2026-02-01' } } as Partial<Evidence>));
    expect(c.latestEvidenceSummary).toContain('already out');
  });

  it('adds up a year and settles it only when it is whole or already decided', () => {
    const quarter = (end: string, revenueUsdM: number) => ({ end, revenueUsdM, filed: '2026-11-05' });
    const history = (n: number) =>
      ({
        basis: 'quarter',
        periods: ['03-31', '06-30', '09-30', '12-31'].slice(0, n).map((d) => quarter(`2026-${d}`, 100)),
      }) as never;
    const claim = { says: 's', quote: 'q', test: { kind: 'year_revenue', year: 2026, op: '>=', value: 350 } } as const;
    expect(grade(claim, evidence({ history: null })).status).toBe('unresolved');
    expect(grade(claim, evidence({ history: history(3) })).status).toBe('unresolved');
    expect(grade(claim, evidence({ history: history(4) })).status).toBe('achieved');
    expect(grade({ ...claim, test: { ...claim.test, value: 250 } }, evidence({ history: history(3) })).status).toBe('achieved');
    expect(grade({ ...claim, test: { ...claim.test, op: '<=', value: 250 } }, evidence({ history: history(3) })).status).toBe(
      'broken'
    );
  });

  it('counts only a restatement filed after the post', () => {
    const claim = { says: 's', quote: 'q', by: '2026-12-01', test: { kind: 'restatement' } } as const;
    const note = (filedAt: string) =>
      ({ notes: [{ kind: 'restated', filedAt, url: 'https://www.sec.gov/y' }] }) as unknown as Partial<Evidence>;
    expect(grade(claim, evidence(note('2026-04-01'))).status).toBe('broken');
    expect(grade(claim, evidence(note('2026-06-01'))).status).toBe('achieved');
  });
});

describe('price targets', () => {
  it('finds the first day a long target or a short target was reached', () => {
    const bars = [bar('2026-05-04', 21, 19), bar('2026-05-05', 26, 22), bar('2026-05-06', 30, 14)];
    const [long] = placeTargets([{ kind: 'target', low: 25, quote: 'q' }], 'long', 20, bars);
    const [short] = placeTargets([{ kind: 'target', low: 15, quote: 'q' }], 'short', 20, bars);
    expect(long.reachedOn).toBe('2026-05-05');
    expect(short.reachedOn).toBe('2026-05-06');
  });

  it('ignores a price that only looks reached before a dividend adjustment', () => {
    const [t] = placeTargets([{ kind: 'target', low: 25, quote: 'q' }], 'long', 20, [bar('2026-05-05', 26, 22, 0.5)]);
    expect(t.reachedOn).toBeNull();
  });

  it('works a percentage out from the entry price', () => {
    const [t] = placeTargets([{ kind: 'target', upsidePct: [50, 100], quote: 'q' }], 'long', 20, []);
    expect([t.low, t.high, t.isDerived]).toEqual([30, 40, true]);
  });

  it('reads a plainly stated target and stays silent when there are two', () => {
    expect(readTargets('My price target is $30.', 'long', 20)[0].low).toBe(30);
    expect(readTargets('Price target of $30. Fair value is $45.', 'long', 20)).toEqual([]);
    expect(readTargets('It trades at $30 today.', 'long', 20)).toEqual([]);
    expect(readTargets('I think the stock can reach $40 by 2028.', 'long', 20)[0].low).toBe(40);
  });

  it('does not take earnings, a company’s worth or the price of copper for a target', () => {
    for (const text of ['The company can earn $8 by 2028.', 'It can earn $8 per share by 2028.', 'I get to a valuation of $12-14 billion.', 'With copper at $6 by 2027 the stock is cheap.', 'Fair value of $6 per pound.'])
      expect(readTargets(text, 'long', 4)).toEqual([]);
  });
});

describe('keeping only what the post says', () => {
  const text = 'My price target is $30 by 2028. Revenue should reach $1.5 billion.';
  it('drops anything that is not word for word in the post', () => {
    const kept = keepProven(
      {
        targets: [
          { kind: 'target', low: 30, quote: 'price target is $30' },
          { kind: 'best_case', low: 99, quote: 'price target is $30' },
        ],
        claims: [
          { says: 'a', quote: 'Revenue should reach $1.5 billion' },
          { says: 'b', quote: 'Profit will double' },
        ],
      },
      text
    );
    expect(kept.targets!.map((t) => t.low)).toEqual([30]);
    expect(kept.claims!.map((c) => c.says)).toEqual(['a']);
  });
  it('sees through curly quotes and spacing', () => {
    expect(isQuoted('It’s  cheap – really', "It's cheap - really")).toBe(true);
    expect(isQuoted('anything', ' ')).toBe(false);
  });
});

describe('what the site publishes', () => {
  it('gives every published claim a quote and links every entry to a known post', () => {
    const ids = new Set(getLiveStore().pitches.map((p) => p.id));
    expect(Object.keys(AUTHOR_WORDS).filter((id) => !ids.has(id))).toEqual([]);
    for (const c of getLiveStore().claims.filter((x) => x.origin === 'author')) expect(c.quote).toBeTruthy();
  });

  it('keeps our checks on the side the call is on', () => {
    for (const call of getCalls()) {
      const ours = getLiveStore().claims.filter((c) => c.origin === 'standard' && call.pitchIds.includes(c.pitchId));
      const wanted = new Map(buildStandardClaims(pitch, call.direction).map((c) => [c.metricKey, c.operator]));
      for (const c of ours) expect(c.operator).toBe(wanted.get(c.metricKey));
    }
  });

  it('puts an author’s open deadlines in the calendar', () => {
    const call = getCalls().find((c) => getSaid(c).some((s) => s.status === 'unresolved' && s.deadlineDate))!;
    const claim = getSaid(call).find((s) => s.status === 'unresolved' && s.deadlineDate)!;
    const items = buildCalendar([], [call], [claim], `${claim.deadlineDate}T00:00:00Z`);
    expect(items.some((i) => i.type === 'due' && i.title === claim.statement)).toBe(true);
  });
});
