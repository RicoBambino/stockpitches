import type { Call, Company, ThesisClaim } from '@/lib/types';
import { HORIZONS, MIN_SESSIONS_TO_SCORE } from '@/engine/calls';

export type CalendarType = 'report' | 'due' | 'milestone';

export interface CalendarItem {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  type: CalendarType;
  ticker: string;
  companySlug: string;
  companyName: string;
  title: string;
  detail: string;
}

export const CALENDAR_LABELS: Record<CalendarType, string> = {
  report: 'Company reports',
  due: 'Author deadlines',
  milestone: 'Call milestones',
};

export const CALENDAR_DAYS = 180;
const DAY_MS = 86_400_000;
/** 52 weeks, so an estimate falls on the same weekday as last year's report. */
const YEAR_DAYS = 364;
/** How long past its estimate a report still counts as on its way. */
const LATE_DAYS = 21;

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** Holidays are ignored, which is why milestones are marked as approximate. */
export function addSessions(day: string, sessions: number): string {
  let date = day;
  for (let left = sessions; left > 0; ) {
    date = addDays(date, 1);
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) left -= 1;
  }
  return date;
}

/** Most companies follow an autumn quarterly report with the annual one, which takes them longer. */
const usualGap = (latest: { form: string; filedAt: string }) =>
  latest.form === '10-Q' && latest.filedAt.slice(5) >= '10-15' && latest.filedAt.slice(5) <= '11-30' ? 105 : 91;

export interface NextReport {
  date: string;
  basis: 'last_year' | 'last_report';
}

/**
 * The best guide to the next report is the same report a year earlier. Without that history we add a
 * typical gap to the latest one.
 */
export function estimateNextReport(company: Pick<Company, 'reports' | 'secHighlights'>, asOf: string): NextReport | null {
  const history = company.reports?.length
    ? company.reports
    : company.secHighlights
        .filter((h) => /\b(10-[QK]|[24]0-F)\b/.test(h.filingType))
        .map((h) => ({ form: h.filingType.replace(/^SEC /, ''), filedAt: h.filedAt }));
  const reports = [...history].sort((a, b) => b.filedAt.localeCompare(a.filedAt));
  const latest = reports[0];
  if (!latest?.filedAt) return null;

  const today = asOf.slice(0, 10);
  const oldestUseful = addDays(today, -LATE_DAYS);
  // Two reports are never filed within a month of each other, bar amendments.
  const fromLastYear = reports
    .map((r) => addDays(r.filedAt, YEAR_DAYS))
    .filter((d) => d > addDays(latest.filedAt, 30))
    .sort()[0];
  // Outside the US some companies report twice a year or once, so a long wait for the next one is normal.
  const foreign = /^([24]0-F|6-K)$/.test(latest.form);
  let estimate: NextReport;
  if (reports.length > 1 && fromLastYear && fromLastYear <= addDays(latest.filedAt, foreign ? 400 : 150)) {
    estimate = { date: fromLastYear, basis: 'last_year' };
  } else if (!foreign) {
    estimate = { date: addDays(latest.filedAt, usualGap(latest)), basis: 'last_report' };
  } else if (latest.form !== '6-K') {
    estimate = { date: addDays(latest.filedAt, YEAR_DAYS), basis: 'last_report' };
  } else return null;
  if (estimate.date < oldestUseful) return null;
  return estimate.date < today ? { ...estimate, date: today } : estimate;
}

const points = (v: number, benchmark: string) =>
  `${Math.abs(v)} ${Math.abs(v) === 1 ? 'point' : 'points'} ${v >= 0 ? 'ahead of' : 'behind'} ${benchmark} so far.`;

/** Everything with a date ahead of it, soonest first. Every date is our own estimate. */
export function buildCalendar(
  companies: Company[],
  calls: Call[],
  claims: ThesisClaim[],
  asOf: string,
  days = CALENDAR_DAYS
): CalendarItem[] {
  const today = asOf.slice(0, 10);
  const last = addDays(today, days);
  const items: CalendarItem[] = [];
  const byCompany = new Map<string, Call[]>();
  for (const c of calls) byCompany.set(c.companyId, [...(byCompany.get(c.companyId) ?? []), c]);

  for (const co of companies) {
    const mine = byCompany.get(co.id);
    if (!mine) continue;
    const base = { ticker: co.ticker, companySlug: co.slug, companyName: co.name };
    const next = estimateNextReport(co, asOf);
    if (next) {
      const checks = new Set(claims.filter((cl) => cl.companyId === co.id && cl.status !== 'unresolved').map((cl) => cl.statement)).size;
      items.push({
        ...base,
        id: `report:${co.id}`,
        date: next.date,
        type: 'report',
        title: `${co.name} should report`,
        detail: `${
          next.basis === 'last_year' ? 'Based on when it filed a year earlier.' : 'Based on its last report alone, so it may be weeks off.'
        }${checks ? ` ${checks} ${checks === 1 ? 'check is' : 'checks are'} graded again.` : ''}`,
      });
    }
  }

  // Dates the authors named themselves, for claims that are still open.
  const callByPost = new Map(calls.flatMap((c) => c.pitchIds.map((id) => [id, c] as const)));
  for (const cl of claims) {
    const c = callByPost.get(cl.pitchId);
    if (cl.origin !== 'author' || !cl.deadlineDate || cl.status !== 'unresolved' || !c) continue;
    items.push({
      ticker: c.ticker,
      companySlug: c.companySlug,
      companyName: c.companyName,
      id: `due:${cl.id}`,
      date: cl.deadlineDate,
      type: 'due',
      title: cl.statement,
      detail: `Said by ${c.authorFirm}, ${c.direction} ${c.companyName}.`,
    });
  }

  for (const c of calls) {
    if (!c.lastDate || c.sessionsOpen < 1) continue;
    const base = { ticker: c.ticker, companySlug: c.companySlug, companyName: c.companyName, type: 'milestone' as const };
    if (c.sessionsOpen < MIN_SESSIONS_TO_SCORE) {
      items.push({
        ...base,
        id: `score:${c.id}`,
        date: addSessions(c.lastDate, MIN_SESSIONS_TO_SCORE - c.sessionsOpen),
        title: `${c.authorFirm}’s ${c.direction} on ${c.companyName} gets its first score`,
        detail: `Calls start to count after ${MIN_SESSIONS_TO_SCORE} sessions.`,
      });
      continue;
    }
    for (const h of HORIZONS) {
      if (h.key === '1M' || c.sessionsOpen >= h.sessions) continue;
      items.push({
        ...base,
        id: `mark:${c.id}:${h.key}`,
        date: addSessions(c.lastDate, h.sessions - c.sessionsOpen),
        title: `${h.label.replace('1 year', 'One year')} since ${c.authorFirm} ${c.direction === 'short' ? 'went short on' : 'pitched'} ${c.companyName}`,
        detail: points(c.alphaPct!, c.benchmarkTicker),
      });
    }
  }

  return items
    .filter((i) => i.date >= today && i.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
