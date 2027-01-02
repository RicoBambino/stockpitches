import type { FinancialHistory, ReportedPeriod } from '@/engine/financial-history';
import { formatDay, inPoints } from '@/lib/format';

/** Reading a company's reported history: single periods, trailing years, and then against now. */
type Flow = 'revenueUsdM' | 'operatingIncomeUsdM' | 'netIncomeUsdM' | 'fcfUsdM' | 'dividendsUsdM' | 'operatingCashUsdM';

const DAY = 86_400_000;
const round1 = (v: number) => Math.round(v * 10) / 10;
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

const signs = new Map<string, string>();
/** "$", "€" or "CN¥", and "CHF " for a currency that has no sign of its own. */
export function moneySign(currency = 'USD'): string {
  let sign = signs.get(currency);
  if (sign === undefined) {
    const parts = new Intl.NumberFormat('en-US', { style: 'currency', currency }).formatToParts(1);
    sign = parts.find((p) => p.type === 'currency')?.value ?? currency;
    if (/[A-Z]$/i.test(sign)) sign += ' ';
    signs.set(currency, sign);
  }
  return sign;
}

export function formatUsdM(value: number, currency?: string): string {
  const abs = Math.abs(value);
  const text =
    abs >= 1_000_000 ? `${(abs / 1_000_000).toFixed(2)}T` : abs >= 1000 ? `${(abs / 1000).toFixed(1)}B` : abs >= 100 ? `${Math.round(abs)}M` : `${abs.toFixed(1)}M`;
  return `${value < 0 ? '-' : ''}${moneySign(currency)}${text}`;
}

export const formatSharesM = (value: number) => (value >= 1000 ? `${(value / 1000).toFixed(2)}B` : `${value.toFixed(1)}M`);

/** "Sep 2026", the month a period ended. Fiscal quarter names differ from company to company. */
export const periodName = (end: string) =>
  new Date(`${end}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export const marginOf = (p: ReportedPeriod | null | undefined): number | null =>
  p && p.operatingIncomeUsdM !== null && p.revenueUsdM !== null && p.revenueUsdM > 0
    ? round1((p.operatingIncomeUsdM / p.revenueUsdM) * 100)
    : null;

/** The matching period a year earlier. Fiscal calendars can end a few days apart. */
export function yearEarlier(history: FinancialHistory, index: number): ReportedPeriod | null {
  const { end } = history.periods[index];
  return history.periods.slice(0, index).find((p) => Math.abs(daysApart(p.end, end) - 365) <= 10) ?? null;
}

/** Percent change. Null when either figure is below zero, where a percentage misleads. */
export const changePct = (now: number | null | undefined, then: number | null | undefined): number | null =>
  now === null || now === undefined || now < 0 || !then || then <= 0 ? null : round1((now / then - 1) * 100);

/** Twelve months up to and including this period. Null when a quarter in between is missing. */
export function trailing(history: FinancialHistory, index: number, key: Flow): number | null {
  if (history.basis === 'year') return history.periods[index][key] ?? null;
  const four = history.periods.slice(index - 3, index + 1);
  if (index < 3 || four.length < 4 || Math.abs(daysApart(four[0].end, four[3].end) - 274) > 14) return null;
  return four.reduce<number | null>((sum, p) => (sum === null || p[key] == null ? null : sum + p[key]), 0);
}

export interface Standing {
  end: string;
  filed: string | null;
  growthPct: number | null;
  /** Over twelve months, so a seasonal business is not judged on its best or worst quarter. */
  marginPct: number | null;
  fcfUsdM: number | null;
  sharesM: number | null;
}

export function standingAt(history: FinancialHistory, index: number): Standing {
  const p = history.periods[index];
  const revenue = trailing(history, index, 'revenueUsdM');
  const operating = trailing(history, index, 'operatingIncomeUsdM');
  return {
    end: p.end,
    filed: p.filed,
    growthPct: changePct(p.revenueUsdM, yearEarlier(history, index)?.revenueUsdM),
    marginPct: revenue && revenue > 0 && operating !== null ? round1((operating / revenue) * 100) : null,
    fcfUsdM: trailing(history, index, 'fcfUsdM'),
    sharesM: p.dilutedSharesM,
  };
}

/** What was public on a given day against what is public today. */
export function thenAndNow(history: FinancialHistory, date: string): { then: Standing; now: Standing; reportsSince: number } | null {
  const known = history.periods.findLastIndex((p) => p.filed !== null && p.filed <= date);
  if (known < 0) return null;
  const last = history.periods.length - 1;
  return { then: standingAt(history, known), now: standingAt(history, last), reportsSince: last - known };
}

export const METRICS = {
  revenue: { label: 'Revenue', read: (p: ReportedPeriod) => p.revenueUsdM, format: formatUsdM, change: 'pct' },
  margin: { label: 'Operating margin', read: marginOf, format: (v: number) => `${v}%`, change: 'points' },
  fcf: { label: 'Free cash flow', read: (p: ReportedPeriod) => p.fcfUsdM, format: formatUsdM, change: 'amount' },
  shares: { label: 'Share count', read: (p: ReportedPeriod) => p.dilutedSharesM, format: (v: number) => formatSharesM(v), change: 'pct' },
  profit: { label: 'Net profit', read: (p: ReportedPeriod) => p.netIncomeUsdM, format: formatUsdM, change: 'amount' },
  cash: { label: 'Cash', read: (p: ReportedPeriod) => p.cashUsdM, format: formatUsdM, change: 'pct' },
} as const;
export type MetricKey = keyof typeof METRICS;

/** Margins far outside this range belong to companies with almost no sales, where they say nothing. */
const MARGIN_LIMIT = 200;

/** The four figures worth a chart for this company. Banks and companies without sales get other ones. */
export function chartMetrics(history: FinancialHistory): MetricKey[] {
  const usable = (key: MetricKey) => {
    const values = history.periods.map(METRICS[key].read).filter((v): v is number => v !== null);
    if (values.length < Math.max(2, history.periods.length / 2) || values.every((v) => v === 0)) return false;
    return key !== 'margin' || values.every((v) => Math.abs(v) <= MARGIN_LIMIT);
  };
  return (Object.keys(METRICS) as MetricKey[]).filter(usable).slice(0, 4);
}

/** "27% more than a year earlier", or null when there is nothing fair to compare with. */
export function changeWords(key: MetricKey, now: number | null, before: number | null, currency?: string): string | null {
  if (now === null || before === null) return null;
  const { change } = METRICS[key];
  const format = (v: number) => METRICS[key].format(v, currency);
  if (change === 'points') {
    const points = round1(now - before);
    return points === 0 ? 'same as a year earlier' : `${inPoints(points)} ${points > 0 ? 'higher' : 'lower'} than a year earlier`;
  }
  if (change === 'amount') return `${format(before)} a year earlier`;
  const pct = changePct(now, before);
  if (pct === null) return `${format(before)} a year earlier`;
  if (Math.abs(pct) < 0.5) return 'about the same as a year earlier';
  return pct > 900 ? `more than ten times a year earlier` : `${Math.round(Math.abs(pct))}% ${pct > 0 ? 'more' : 'less'} than a year earlier`;
}

/** One plain sentence about the latest report, for the top of the section and for search results. */
export function describeLatest(history: FinancialHistory): string {
  const i = history.periods.length - 1;
  const p = history.periods[i];
  const before = yearEarlier(history, i);
  const span = history.basis === 'quarter' ? 'quarter' : 'year';
  const parts: string[] = [];
  if (p.revenueUsdM) {
    const words = changeWords('revenue', p.revenueUsdM, before?.revenueUsdM ?? null, history.currency);
    parts.push(`revenue was ${formatUsdM(p.revenueUsdM, history.currency)}${words ? `, ${words}` : ''}`);
  } else if (p.netIncomeUsdM !== null) {
    parts.push(p.netIncomeUsdM < 0 ? `the company lost ${formatUsdM(-p.netIncomeUsdM, history.currency)}` : `net profit was ${formatUsdM(p.netIncomeUsdM, history.currency)}`);
  }
  const margin = marginOf(p);
  const marginBefore = marginOf(before);
  if (margin !== null && Math.abs(margin) <= MARGIN_LIMIT) {
    const moved = marginBefore !== null && Math.abs(marginBefore) <= MARGIN_LIMIT && margin !== marginBefore;
    parts.push(`the operating margin was ${margin}%${moved ? `, ${margin > marginBefore ? 'up' : 'down'} from ${marginBefore}%` : ''}`);
  }
  return `In the ${span} to ${formatDay(p.end)}, ${parts.join('. ')
    .replace(/\. the /, '. The ')}.`;
}
