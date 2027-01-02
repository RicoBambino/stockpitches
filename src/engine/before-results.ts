import { coverWords, type DividendView } from '@/engine/dividend';
import { estimateNextReport } from '@/engine/calendar';
import type { FeedEvent } from '@/engine/events';
import { WARNING_KINDS, type FilingNote } from '@/engine/filing-notes';
import type { ResultsEntry } from '@/engine/results-report';
import type { Call, Company, ThesisClaim } from '@/lib/types';
import { formatDay } from '@/lib/format';

/**
 * What is worth knowing before a company reports. No company has to announce its date to the SEC, so the day
 * is our estimate: the same report a year earlier plus 52 weeks. In the 4,694 quarterly reports we could
 * check it with, 71% came within three days of it and 94% within a week.
 */
export interface Preview {
  /** The day we expect it, YYYY-MM-DD. */
  on: string;
  /** The end of the period of the last report, and what it said. */
  last: { headline: string; end: string } | null;
  /** Checks that pass or fail by little, nearest to the line first. */
  close: { label: string; value: string; passes: boolean }[];
  /** What authors said would happen and is still open. */
  said: { id: string; author: string; callId: string; statement: string; by: string | null }[];
  /** How the stock moved around the last few reports, newest first. Empty without prices. */
  moves: { on: string; stockPct: number }[];
  warnings: FilingNote[];
  dividend: string | null;
}

const DAY_MS = 86_400_000;
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
/** Two reports are never this close together. */
const SAME_REPORT_DAYS = 45;
/** The numbers come out this long before the filing at most, and before that a company can only hint at them. */
const RELEASE_DAYS = 60;
/** A release this much ahead of last year's day is a hint at the numbers, not the numbers. */
const HINT_DAYS = 14;
/** The card shows up this long before, the alert a few days before. */
export const CARD_DAYS = 21;
export const ALERT_DAYS = 3;
/** After this the estimate was wrong, and saying nothing is better. */
const LATE_DAYS = 6;
/** The figures of a report are out this soon after it was filed. */
const FIGURES_DAYS = 20;

interface ReportDay {
  on: string;
  /** False when we only know the day of the filing, which can be weeks after the numbers. */
  exact: boolean;
}

/** The day each filed report was announced, oldest first. The numbers come with the last release before the filing. */
function reportDays(filed: string[], releases: string[]): ReportDay[] {
  return filed.map((day, i) => {
    const from = [filed[i - 1] ?? '', addDays(day, -RELEASE_DAYS)].sort().at(-1)!;
    const release = releases.findLast((r) => r <= day && r > from);
    return { on: release ?? day, exact: release !== undefined };
  });
}

/** Null when last year gives no day to go by, or the day is too far off. */
export function expectedOn(company: Pick<Company, 'reports' | 'secHighlights'>, announced: string[], today: string): string | null {
  const releases = [...new Set(announced)].sort();
  const filed = (company.reports ?? []).map((r) => r.filedAt).sort();
  const isAmerican = (company.reports ?? []).length > 0 && company.reports!.every((r) => r.form.startsWith('10-'));
  // Some companies publish sales every month, which are not the results people wait for.
  const lastYear = releases.filter((d) => d > addDays(releases.at(-1)!, -365)).length;
  const regular = lastYear <= (isAmerican ? 7 : 5);
  // Abroad nothing says which filing belongs to which release, so of several close together the last one counts.
  const days = !regular
    ? []
    : isAmerican
      ? reportDays(filed, releases)
      : releases.filter((d, i) => !releases[i + 1] || releases[i + 1] > addDays(d, RELEASE_DAYS)).map((on) => ({ on, exact: true }));
  const latest = days.at(-1)?.on;
  const newer = isAmerican ? releases.findLast((r) => r > filed.at(-1)!) : undefined;
  const next = latest
    ? days
        .map((d) => ({ on: addDays(d.on, 364), isOut: newer !== undefined && newer >= addDays(d.on, 364 - (d.exact ? HINT_DAYS : SAME_REPORT_DAYS)) }))
        .find((d) => d.on > addDays(latest, SAME_REPORT_DAYS) && !d.isOut)?.on
    : undefined;
  // The annual report is a longer wait, but never half a year for a company that reports each quarter.
  const usable = next && days.length > 1 && Date.parse(next) - Date.parse(latest!) <= 190 * DAY_MS ? next : null;
  const estimate = estimateNextReport(company, today);
  const on = usable ?? (estimate?.basis === 'last_year' && estimate.date > today ? estimate.date : null);
  return on && on >= addDays(today, -LATE_DAYS) && on <= addDays(today, CARD_DAYS) ? on : null;
}

/** How far a figure is from the line, against the size of the line. */
const distance = (c: ThesisClaim) => Math.abs(c.latestObservedValue! - c.targetValue!) / Math.max(1, Math.abs(c.targetValue!));
const NEAR = 0.6;

export function buildPreview(input: {
  company: Company;
  entries: ResultsEntry[];
  claims: ThesisClaim[];
  calls: Call[];
  notes: FilingNote[];
  dividend: DividendView | null;
  today: string;
}): Preview | null {
  const { company, entries, claims, calls, notes, dividend, today } = input;
  const releases = notes.filter((n) => n.kind === 'results').map((n) => n.filedAt);
  const on = expectedOn(company, [...entries.flatMap((e) => (e.announced === e.report.filedAt ? [] : [e.announced])), ...releases], today);
  if (!on) return null;
  // The SEC's file of figures can be months behind for some companies. An old quarter is not "last time".
  const newest = (company.reports ?? []).map((r) => r.filedAt).sort().at(-1);
  const isBehind = Boolean(entries[0] && newest && newest > addDays(entries[0].report.filedAt, FIGURES_DAYS));
  const latest = isBehind ? undefined : entries[0];
  // It has just reported, so there is nothing to wait for.
  if (latest && latest.announced > addDays(on, -SAME_REPORT_DAYS)) return null;

  const graded = [...new Map(claims.filter((c) => c.origin !== 'author' && c.targetValue !== null && c.latestObservedValue !== null).map((c) => [c.statement, c])).values()];
  const callOf = new Map(calls.flatMap((c) => c.pitchIds.map((id) => [id, c] as const)));
  const since = latest?.announced ?? addDays(on, -100);
  return {
    on,
    last: latest ? { headline: latest.report.headline, end: latest.report.end } : null,
    close: graded
      .filter((c) => distance(c) <= NEAR)
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, 3)
      .map((c) => ({ label: c.statement, value: c.latestEvidenceSummary ?? '', passes: c.status !== 'broken' && c.status !== 'watch' })),
    said: claims
      .filter((c) => c.origin === 'author' && (c.status === 'unresolved' || c.status === 'on_track' || c.status === 'watch') && callOf.has(c.pitchId))
      .slice(0, 4)
      .map((c) => {
        const call = callOf.get(c.pitchId)!;
        return { id: c.id, author: call.authorFirm, callId: call.id, statement: c.statement, by: c.deadlineDate };
      }),
    moves: entries.flatMap((e) => (e.reaction ? [{ on: e.announced, stockPct: e.reaction.stockPct }] : [])).slice(0, 4),
    warnings: notes.filter((n) => WARNING_KINDS.has(n.kind) && n.filedAt >= since),
    dividend: dividend && !isBehind && dividend.now.status !== 'covered' ? `${coverWords(dividend, dividend.now)} over the last twelve months.` : null,
  };
}

export const hasContent = (p: Preview) => Boolean(p.last || p.close.length || p.said.length || p.moves.length || p.warnings.length || p.dividend);

const largest = (moves: Preview['moves']) => [...moves].sort((a, b) => Math.abs(b.stockPct) - Math.abs(a.stockPct))[0];

/** The note itself, once the day is near. */
export function previewEvent(company: Company, preview: Preview | null, today: string): FeedEvent[] {
  if (!preview || !hasContent(preview)) return [];
  const date = addDays(preview.on, -ALERT_DAYS);
  if (date > today) return [];
  const swing = largest(preview.moves);
  const detail = [
    preview.last && `Last time: ${preview.last.headline}.`,
    preview.close[0] && `Closest call among the checks: ${preview.close[0].label}. ${preview.close[0].value}`,
    preview.said[0] && `${preview.said[0].author} said: ${preview.said[0].statement}.`,
    swing && Math.abs(swing.stockPct) >= 5 && `The stock moved ${swing.stockPct > 0 ? '+' : ''}${swing.stockPct}% around the report of ${formatDay(swing.on)}.`,
    preview.warnings.length > 0 && `${preview.warnings.length} ${preview.warnings.length === 1 ? 'warning' : 'warnings'} since the last report.`,
    !preview.close.length && preview.dividend,
  ]
    .filter(Boolean)
    .map((s) => String(s).replace(/\.\.$/, '.'))
    .join(' ');
  return [
    {
      ticker: company.ticker,
      companySlug: company.slug,
      companyName: company.name,
      id: `before:${company.ticker}:${preview.on}`,
      type: 'before_results',
      date,
      title: `${company.name} should report around ${formatDay(preview.on).replace(/, \d{4}$/, '')}`,
      detail,
      tone: 'neutral',
      sourceUrl: null,
    },
  ];
}
