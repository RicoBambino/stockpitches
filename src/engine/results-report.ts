import { inPoints } from '@/lib/format';
import type { FilingNote } from '@/engine/filing-notes';
import type { FinancialHistory } from '@/engine/financial-history';
import { changePct, formatSharesM, formatUsdM, periodName, standingAt, yearEarlier } from '@/lib/progress';
import type { DailyBar } from '@/lib/types';

/** Results day: what the newest report changed, against the one before it. */
export type CheckId = 'growth' | 'margin' | 'shares';
export type CheckResult = 'pass' | 'fail' | 'unknown';

export interface CheckChange {
  id: CheckId;
  label: string;
  before: CheckResult;
  after: CheckResult;
  beforeValue: number | null;
  afterValue: number | null;
}

export interface ResultFigure {
  label: string;
  value: string;
  /** Against the same period a year earlier. */
  note: string | null;
  good: boolean | null;
}

export interface ResultsReport {
  /** End of the period reported on. */
  end: string;
  filedAt: string;
  span: 'quarter' | 'year';
  /** "revenue rose 4%, operating margin 9.1%", without the name of the company. */
  headline: string;
  figures: ResultFigure[];
  checks: CheckChange[];
  /** Checks that crossed the line with this report. */
  flipped: CheckChange[];
}

/** The same lines as the standard checks on every long call. */
const CHECKS: { id: CheckId; label: string; passes: (v: number) => boolean }[] = [
  { id: 'growth', label: 'Revenue is growing at least 3% a year', passes: (v) => v >= 3 },
  { id: 'margin', label: 'Operating margin is at least 8%', passes: (v) => v >= 8 },
  { id: 'shares', label: 'Share count grows no more than 2.5% a year', passes: (v) => v <= 2.5 },
];

const round1 = (v: number) => Math.round(v * 10) / 10;

function readings(history: FinancialHistory, i: number): Record<CheckId, number | null> {
  const at = standingAt(history, i);
  return { growth: at.growthPct, margin: at.marginPct, shares: changePct(at.sharesM, yearEarlier(history, i)?.dilutedSharesM) };
}

const moved = (now: number | null, before: number | null, format: (v: number) => string) =>
  now === null || before === null ? null : `${format(before)} a year earlier`;

/**
 * The report at `index` against the one before it. Null when the filing had no usable date or figures.
 * `financial` leaves out growth and margin, which mean little for a lender or a property company.
 */
export function reportAt(history: FinancialHistory, index: number, financial = false): ResultsReport | null {
  const p = history.periods[index];
  if (!p?.filed || (p.revenueUsdM === null && p.netIncomeUsdM === null)) return null;
  const before = yearEarlier(history, index);
  const money = (v: number) => formatUsdM(v, history.currency);
  const now = readings(history, index);
  const then = index > 0 ? readings(history, index - 1) : { growth: null, margin: null, shares: null };
  const grade = (value: number | null, passes: (v: number) => boolean): CheckResult =>
    value === null ? 'unknown' : passes(value) ? 'pass' : 'fail';
  const checks = CHECKS.filter((c) => !financial || c.id === 'shares').map((c): CheckChange => ({
    id: c.id,
    label: c.label,
    before: grade(then[c.id], c.passes),
    after: grade(now[c.id], c.passes),
    beforeValue: then[c.id],
    afterValue: now[c.id],
  }));

  const revenueChange = changePct(p.revenueUsdM, before?.revenueUsdM);
  const parts: string[] = [];
  if (p.revenueUsdM !== null && p.revenueUsdM > 0) {
    parts.push(
      revenueChange === null || Math.abs(revenueChange) > 900
        ? `revenue ${money(p.revenueUsdM)}`
        : Math.abs(revenueChange) < 0.5
          ? 'revenue flat'
          : `revenue ${revenueChange > 0 ? 'up' : 'down'} ${Math.round(Math.abs(revenueChange)) || '<1'}%`
    );
  }
  if (p.netIncomeUsdM !== null) parts.push(p.netIncomeUsdM < 0 ? `a loss of ${money(-p.netIncomeUsdM)}` : `profit of ${money(p.netIncomeUsdM)}`);

  const figures: ResultFigure[] = [];
  if (p.revenueUsdM !== null) {
    figures.push({
      label: 'Revenue',
      value: money(p.revenueUsdM),
      note: revenueChange === null ? moved(p.revenueUsdM, before?.revenueUsdM ?? null, money) : `${revenueChange > 0 ? '+' : ''}${revenueChange}% on a year earlier`,
      good: revenueChange === null ? null : revenueChange > 0,
    });
  }
  if (p.netIncomeUsdM !== null) {
    const was = before?.netIncomeUsdM ?? null;
    figures.push({ label: 'Net profit', value: money(p.netIncomeUsdM), note: moved(p.netIncomeUsdM, was, money), good: was === null ? null : p.netIncomeUsdM > was });
  }
  if (!financial && now.margin !== null && Math.abs(now.margin) <= 200) {
    const step = then.margin === null || Math.abs(then.margin) > 200 ? null : round1(now.margin - then.margin);
    figures.push({
      label: 'Operating margin, 12 months',
      value: `${now.margin}%`,
      note: step === null ? null : step === 0 ? 'same as the last report' : `${inPoints(step)} ${step > 0 ? 'higher' : 'lower'} than the last report`,
      good: step === null || step === 0 ? null : step > 0,
    });
  }
  if (p.fcfUsdM !== null) {
    const was = before?.fcfUsdM ?? null;
    figures.push({ label: 'Free cash flow', value: money(p.fcfUsdM), note: moved(p.fcfUsdM, was, money), good: was === null ? null : p.fcfUsdM > was });
  }
  if (p.dilutedSharesM !== null) {
    figures.push({
      label: 'Share count',
      value: formatSharesM(p.dilutedSharesM),
      note: now.shares === null ? null : now.shares === 0 ? 'same as a year earlier' : `${now.shares > 0 ? '+' : ''}${now.shares}% on a year earlier`,
      good: now.shares === null || now.shares === 0 ? null : now.shares < 0,
    });
  }
  return {
    end: p.end,
    filedAt: p.filed,
    span: history.basis,
    headline: parts.join(', '),
    figures,
    checks,
    flipped: checks.filter((c) => c.before !== 'unknown' && c.after !== 'unknown' && c.before !== c.after),
  };
}

/** Every report published from `since` on, newest first. */
export function reportsSince(history: FinancialHistory | null, since: string, financial = false): ResultsReport[] {
  if (!history) return [];
  // After a listing or a spin-off, last year's quarter first appears beside this year's in one filing. Only the newest is news.
  const isNews = (i: number) => !history.periods.slice(i + 1).some((later) => later.filed === history.periods[i].filed);
  return history.periods
    .flatMap((p, i) => (p.filed && p.filed >= since && isNews(i) ? (reportAt(history, i, financial) ?? []) : []))
    .reverse();
}

export const latestReport = (history: FinancialHistory | null, financial = false): ResultsReport | null =>
  history ? reportAt(history, history.periods.length - 1, financial) : null;

/** "Now fails: operating margin 7.4%, was 8.6%." or that nothing crossed a line. */
export function describeFlips(report: ResultsReport): string {
  const graded = report.checks.filter((c) => c.after !== 'unknown');
  if (!graded.length) return `Figures for the ${report.span} to ${periodName(report.end)}.`;
  const say = (c: CheckChange) => `“${c.label}” (${c.afterValue}%, was ${c.beforeValue}%)`;
  const lost = report.flipped.filter((c) => c.after === 'fail');
  const won = report.flipped.filter((c) => c.after === 'pass');
  if (lost.length || won.length) {
    return [lost.length ? `Now fails ${lost.map(say).join(' and ')}.` : '', won.length ? `Now passes ${won.map(say).join(' and ')}.` : ''].filter(Boolean).join(' ');
  }
  const passing = graded.filter((c) => c.after === 'pass').length;
  return passing === graded.length
    ? `Still passes ${graded.length === 1 ? 'the standard check' : `all ${graded.length} standard checks`}.`
    : `Passes ${passing} of ${graded.length} standard checks, the same ones as before.`;
}

export interface Reaction {
  /** Last close before the news and first close after it. */
  from: string;
  to: string;
  stockPct: number;
  indexPct: number | null;
}

/** A report with the day its numbers were announced and what the price did around it. */
export interface ResultsEntry {
  report: ResultsReport;
  announced: string;
  reaction: Reaction | null;
}

/** The day the numbers reached the market: the press release if there was one, or else the filing. */
export function announcedOn(report: ResultsReport, notes: FilingNote[]): string {
  const release = notes
    .filter((n) => n.kind === 'results' && n.filedAt <= report.filedAt && Date.parse(report.filedAt) - Date.parse(n.filedAt) <= 45 * 86_400_000 && n.filedAt > report.end)
    .map((n) => n.filedAt)
    .sort()
    // An early hint, or last quarter's late release, can fall in the same weeks. The numbers come with the last one.
    .at(-1);
  return release ?? report.filedAt;
}

/**
 * From the last close before the news to the first close after it. A company can announce before the
 * open or after the close, and the filing only gives the day, so the window spans both.
 */
export function reaction(bars: DailyBar[], benchmark: DailyBar[], day: string): Reaction | null {
  const before = bars.findLastIndex((b) => b.date < day);
  const after = bars.findIndex((b) => b.date > day);
  if (before < 0 || after < 0) return null;
  const change = (list: DailyBar[], from: string, to: string) => {
    const a = list.findLast((b) => b.date <= from);
    const b = list.findLast((x) => x.date <= to);
    return a && b ? round1((b.adjClose / a.adjClose - 1) * 100) : null;
  };
  const from = bars[before].date;
  const to = bars[after].date;
  return { from, to, stockPct: change(bars, from, to)!, indexPct: change(benchmark, from, to) };
}
