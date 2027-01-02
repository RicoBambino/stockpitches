import {
  chooseAccounts,
  DAY_MS,
  isYear,
  MAX_FACT_AGE_DAYS,
  quarter,
  readSeries,
  shiftDays,
  toUsdM,
  type CompanyFacts,
  type Period,
} from '@/engine/thesis-evaluator';

/** One reported quarter or year. Null means the filing does not support the figure. */
export interface ReportedPeriod {
  end: string;
  /**
   * The day these figures became public, which decides what was known when a call was made. Null for
   * a period that cannot be told apart from the filings, kept so the timeline has no hidden gap.
   */
  filed: string | null;
  revenueUsdM: number | null;
  operatingIncomeUsdM: number | null;
  netIncomeUsdM: number | null;
  fcfUsdM: number | null;
  dilutedSharesM: number | null;
  cashUsdM: number | null;
  /** Only for companies that pay one. */
  dividendsUsdM?: number | null;
  /** Declared for one share, in units of the currency rather than millions. */
  dividendPerShare?: number | null;
  operatingCashUsdM?: number | null;
}

export interface FinancialHistory {
  /** The money the company reports in. Left out for US dollars, and then every `UsdM` really is in dollars. */
  currency?: string;
  basis: 'quarter' | 'year';
  /** Oldest first. */
  periods: ReportedPeriod[];
}

export const MAX_QUARTERS = 16;
const MAX_YEARS = 6;
/** A jump this large between two reports is a split, a merger or a change of unit, not dilution. */
const SHARE_BREAK = 2.5;

const EMPTY_PERIOD: ReportedPeriod = {
  end: '',
  filed: null,
  revenueUsdM: null,
  operatingIncomeUsdM: null,
  netIncomeUsdM: null,
  fcfUsdM: null,
  dilutedSharesM: null,
  cashUsdM: null,
};

const yearly = (rows: Period[], end: string) => rows.find((r) => r.end === end && isYear(r)) ?? null;

/** Counts from before a split are on another scale, so the line starts after the last such break. */
function dropBeforeSplit(periods: ReportedPeriod[]): ReportedPeriod[] {
  let start = 0;
  let last: number | null = null;
  periods.forEach((p, i) => {
    if (p.dilutedSharesM === null) return;
    if (last !== null && (p.dilutedSharesM > last * SHARE_BREAK || last > p.dilutedSharesM * SHARE_BREAK)) start = i;
    last = p.dilutedSharesM;
  });
  return start ? periods.map((p, i) => (i < start ? { ...p, dilutedSharesM: null } : p)) : periods;
}

/**
 * What the company reported, period by period, from the same EDGAR file and the same tags as the
 * latest figures. Quarters where they exist, otherwise full years, which is all many foreign
 * companies file.
 */
export function readHistory(file: CompanyFacts, asOf: string): FinancialHistory | null {
  const cutoff = shiftDays(asOf.slice(0, 10), -MAX_FACT_AGE_DAYS);
  const accounts = chooseAccounts(file, cutoff);
  const s = readSeries(file, cutoff, accounts);
  const everything = Object.values(s).flat();
  const paysDividend = s.dividends.some((r) => r.val > 0);

  const perShare = (read: (rows: Period[], end: string) => Period | null, end: string) => {
    const rate = read(s.dividendPerShare, end)?.val;
    return rate === undefined ? null : Math.round(rate * 1e4) / 1e4;
  };
  const report = (read: (rows: Period[], end: string) => Period | null, end: string): ReportedPeriod => {
    const flow = (rows: Period[]) => {
      const period = read(rows, end);
      return period && toUsdM(period.val);
    };
    const cashIn = read(s.operatingCash, end);
    const spent = read(s.capex, end);
    const cash = s.cash.find((r) => r.end === end);
    // The shortest stretch is the quarter itself. The fourth quarter only has the year's average.
    const shares = s.shares.filter((r) => r.end === end).pop();
    return {
      end,
      // A company that changes tags repeats old figures under the new one, so the first filing with
      // anything at all for this date is the one that made it public.
      filed: everything.filter((r) => r.end === end).map((r) => r.filed).sort()[0],
      revenueUsdM: flow(s.revenue),
      operatingIncomeUsdM: flow(s.operatingIncome),
      netIncomeUsdM: flow(s.netIncome),
      fcfUsdM: cashIn && spent ? toUsdM(cashIn.val - Math.abs(spent.val)) : null,
      dilutedSharesM: shares && shares.val > 0 ? Math.round(shares.val / 1e4) / 100 : null,
      cashUsdM: cash ? toUsdM(cash.val) : null,
      ...(paysDividend && {
        dividendsUsdM: flow(s.dividends),
        dividendPerShare: perShare(read, end),
        operatingCashUsdM: flow(s.operatingCash),
      }),
    };
  };

  const build = (read: (rows: Period[], end: string) => Period | null, spacing: number, limit: number) => {
    const flows = [s.revenue, s.netIncome, s.operatingCash];
    const ends = [...new Set(flows.flat().map((r) => r.end))]
      .filter((end) => flows.some((rows) => read(rows, end)))
      .sort()
      .reverse();
    const periods: ReportedPeriod[] = [];
    for (const end of ends) {
      const next = periods.at(-1)?.end;
      const steps = next ? Math.round((Date.parse(next) - Date.parse(end)) / DAY_MS / spacing) : 1;
      // Two ends inside one period mean the fiscal year moved, and years of silence mean a new company.
      if (steps < 1 || steps > 4) break;
      for (let k = 1; k < steps; k += 1) periods.push({ ...EMPTY_PERIOD, end: shiftDays(next!, -spacing * k) });
      periods.push(report(read, end));
      if (periods.length >= limit) break;
    }
    return dropBeforeSplit(periods.slice(0, limit).reverse());
  };

  const quarters = build(quarter, 91, MAX_QUARTERS);
  const money = accounts.currency === 'USD' ? {} : { currency: accounts.currency };
  const years = build(yearly, 365, MAX_YEARS);
  // Some foreign companies tag a quarter now and then, and only their annual report every time.
  const isBehind = quarters.length > 0 && years.length >= 2 && years.at(-1)!.end > shiftDays(quarters.at(-1)!.end, 100);
  if (quarters.length >= 4 && !isBehind) return { ...money, basis: 'quarter', periods: quarters };
  return years.length >= 2 ? { ...money, basis: 'year', periods: years } : null;
}
