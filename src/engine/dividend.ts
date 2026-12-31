import type { FinancialHistory, ReportedPeriod } from '@/engine/financial-history';
import type { Company } from '@/lib/types';
import { trailing, yearEarlier } from '@/lib/progress';

/** Whether a company earns what it pays out. All amounts are over twelve months, in the money it reports in. */
export type CoverStatus = 'covered' | 'thin' | 'short';
/** What the dividend is measured against. Cash flow says little about a bank, and capital spending is how a landlord grows. */
export type CoverBasis = 'free cash flow' | 'operating cash flow' | 'net profit';

export interface DividendPoint {
  end: string;
  filed: string | null;
  paidM: number;
  earnedM: number;
  status: CoverStatus;
}

export interface DividendView {
  currency?: string;
  basis: CoverBasis;
  now: DividendPoint;
  /** The report before. */
  before: DividendPoint | null;
  /** Oldest first. */
  points: DividendPoint[];
  /** The latest payment for one share, against the same quarter or year before. Null when it does not fit what was paid in all. */
  perShare: { now: number; yearAgo: number | null; isCut: boolean; span: 'quarter' | 'year' } | null;
}

/** Above this share of the cash there is little left for a bad year. */
export const THIN_PCT = 75;

const statusOf = (paid: number, earned: number): CoverStatus =>
  earned <= 0 || paid > earned ? 'short' : (paid / earned) * 100 > THIN_PCT ? 'thin' : 'covered';

/** Two for one or the other way round: payments for one share are then not comparable. Counts from before a split are left empty. */
const sameShares = (then: number | null, now: number | null) => (then === null ? now === null : now === null || (then / now < 1.4 && now / then < 1.4));

const paidForOne = (p: ReportedPeriod) => (p.dividendsUsdM && p.dilutedSharesM ? p.dividendsUsdM / p.dilutedSharesM : null);
/** A quarter in which two payments were declared, or a total since January, is not what a share brings in a quarter. */
function isPlausible(p: ReportedPeriod): boolean {
  const paid = paidForOne(p);
  return !paid || !p.dividendPerShare || (p.dividendPerShare / paid < 1.75 && paid / p.dividendPerShare < 1.75);
}

/** Some reports give the dividend on preferred shares in the place of the whole one: the total collapses while a share gets the same. */
function isPartial({ basis, periods }: FinancialHistory, i: number): boolean {
  const { dividendsUsdM: paid, dividendPerShare: rate } = periods[i];
  const before = periods.slice(Math.max(0, i - 3), i);
  if (basis !== 'quarter' || !paid || !rate || before.length < 3) return false;
  return before.every((p) => p.dividendsUsdM && paid < p.dividendsUsdM * 0.4 && (!p.dividendPerShare || rate > p.dividendPerShare * 0.6));
}

export function basisFor(company: Pick<Company, 'sectorSlug' | 'industry'>): CoverBasis {
  if (company.sectorSlug === 'real-estate' || /\bREIT\b|real estate investment/i.test(company.industry)) return 'operating cash flow';
  // A utility never stops building, and its rates pay for that later. Pipelines are built once.
  if (company.sectorSlug === 'utilities' && !/transmission|pipe/i.test(company.industry)) return 'net profit';
  return company.sectorSlug === 'financials' || /\b(BDC|bank|insur)/i.test(company.industry) ? 'net profit' : 'free cash flow';
}

const FLOW = { 'free cash flow': 'fcfUsdM', 'operating cash flow': 'operatingCashUsdM', 'net profit': 'netIncomeUsdM' } as const;

/** Null for a company that pays nothing, or whose filings do not show both sides. */
export function readDividend(company: Pick<Company, 'sectorSlug' | 'industry'>, history: FinancialHistory | null): DividendView | null {
  if (!history) return null;
  const basis = basisFor(company);
  const points = history.periods.flatMap((p, i): DividendPoint[] => {
    const paid = trailing(history, i, 'dividendsUsdM');
    const earned = trailing(history, i, FLOW[basis]);
    if (paid === null || earned === null || paid <= 0) return [];
    if (history.periods.slice(Math.max(0, i - 3), i + 1).some((_, k, window) => isPartial(history, i - window.length + 1 + k))) return [];
    return [{ end: p.end, filed: p.filed, paidM: paid, earnedM: earned, status: statusOf(paid, earned) }];
  });
  const now = points.at(-1);
  const last = history.periods.length - 1;
  if (!now || now.end !== history.periods[last].end) return null;
  const latest = history.periods[last];
  const rate = latest.dividendPerShare;
  const then = yearEarlier(history, last);
  const comparable = then && sameShares(then.dilutedSharesM, latest.dilutedSharesM);
  const yearAgo = (comparable && then.dividendPerShare) || null;
  // Lower than anything paid since: one special payment last year does not make this one a cut, and a cut is news once.
  const others = history.periods
    .slice(Math.max(0, last - (history.basis === 'quarter' ? 4 : 2)), last)
    .flatMap((p) => (p.dividendPerShare && sameShares(p.dilutedSharesM, latest.dilutedSharesM) ? [p.dividendPerShare] : []));
  const isClear = isPlausible(latest) && (!yearAgo || isPlausible(then!));
  const paid = paidForOne(latest);
  const paidThen = then && paidForOne(then);
  // Half the rate or less while the total stays the same is a split that the share counts do not show.
  const isSplit = Boolean(rate && yearAgo && rate <= yearAgo * 0.6 && latest.dividendsUsdM && then?.dividendsUsdM && latest.dividendsUsdM > then.dividendsUsdM * 0.9);
  const isCut = Boolean(rate && yearAgo && !isSplit && rate < Math.min(yearAgo, ...others) * 0.95 && (isClear || (paid && paidThen && paid < paidThen * 0.95)));
  return {
    ...(history.currency && { currency: history.currency }),
    basis,
    now,
    before: points.at(-2)?.end === history.periods[last - 1]?.end ? (points.at(-2) ?? null) : null,
    points,
    perShare: rate && (isClear || isCut) ? { now: rate, yearAgo: isSplit ? null : yearAgo, isCut, span: history.basis } : null,
  };
}

export const paidPct = (p: Pick<DividendPoint, 'paidM' | 'earnedM'>): number | null =>
  p.earnedM > 0 ? Math.round((p.paidM / p.earnedM) * 100) : null;

/** "It paid out 62% of its free cash flow", or that there was none. */
export function coverWords({ basis }: DividendView, p: DividendPoint): string {
  const pct = paidPct(p);
  return pct === null
    ? `It paid a dividend while its ${basis} was below zero`
    : pct > 999
      ? `It paid out more than ten times its ${basis}`
      : `It paid out ${pct}% of its ${basis}`;
}

/** What the latest report did to the dividend, when it is worth telling an owner. */
export function dividendChange(view: DividendView): 'uncovered' | 'covered_again' | 'cut' | null {
  const { now, before, perShare } = view;
  if (perShare?.isCut) return 'cut';
  if (!before) return null;
  if (now.status === 'short' && before.status !== 'short') return 'uncovered';
  // Just above the line can flip back next time, so good news waits until there is room.
  return now.status === 'covered' && before.status === 'short' ? 'covered_again' : null;
}
