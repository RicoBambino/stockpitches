import type { EnrichedStore } from '@/engine/enrich';
import type { FeedEvent } from '@/engine/events';
import {
  button,
  clip,
  frame,
  oneLine,
  paragraph,
  rowsHtml,
  rowsText,
  sectionTitle,
  shortDay,
  textFrame,
  withStop,
  type EmailRow,
  type RenderedEmail,
} from '@/lib/email/layout';
import { SITE_URL } from '@/lib/format';
import { describeThesis, formatMetric, gradeUserThesis, THESIS_METRICS, type Portfolio, type UserThesis } from '@/lib/portfolio';

export type AlertStore = Pick<EnrichedStore, 'calls' | 'companies'>;

export interface AlertItem {
  /** Recorded once the email is accepted, so the same item is never sent twice. */
  key: string;
  kind: 'check' | 'stock' | 'author';
  ticker: string;
  companySlug: string;
  title: string;
  detail: string;
  /** Null for checks, which describe a state and not a dated event. */
  date: string | null;
  tone: FeedEvent['tone'];
  sourceUrl: string | null;
}

export const ALERT_WINDOW_DAYS = 7;
const MAX_ROWS = 20;

/** The later of a week ago and the moment the reader switched alerts on. */
export function alertsSince(now: Date, switchedOnAt: string | null): Date {
  const weekAgo = now.getTime() - ALERT_WINDOW_DAYS * 86_400_000;
  const on = switchedOnAt ? Date.parse(switchedOnAt) : NaN;
  return new Date(Number.isNaN(on) ? weekAgo : Math.max(weekAgo, on));
}

const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/**
 * One key per rule, not per reading: a check that keeps failing stays quiet while the number moves,
 * and changing the rule starts a new one.
 */
export const thesisKey = (t: UserThesis) => `thesis:${t.id}:${t.metric}${t.operator}${t.target}:fails`;

function observedSentence(t: UserThesis, observed: number): string {
  const value = formatMetric(t.metric, observed);
  switch (THESIS_METRICS[t.metric].group) {
    case 'SEC filings':
      return `Latest filing says ${value}.`;
    case 'Price':
      return `The last price we have is ${value}.`;
    default:
      return `It is now ${value}.`;
  }
}

/** Events carry no author, but call-related ids end in the id of the call they are about. */
function authorsByCall(store: AlertStore): Map<string, string> {
  return new Map(store.calls.map((c) => [c.id, c.authorSlug]));
}

const callIdOf = (eventId: string) => eventId.slice(eventId.indexOf(':') + 1);

export function buildAlertsForUser(
  portfolio: Portfolio,
  events: FeedEvent[],
  store: AlertStore,
  since: Date
): AlertItem[] {
  const companies = new Map(store.companies.map((c) => [c.ticker.toUpperCase(), c]));
  const alerts: AlertItem[] = [];

  for (const t of portfolio.theses) {
    const company = companies.get(t.ticker.toUpperCase());
    const { status, observed } = gradeUserThesis(t, company);
    if (!company || status !== 'fails' || observed === null) continue;
    alerts.push({
      key: thesisKey(t),
      kind: 'check',
      ticker: company.ticker,
      companySlug: company.slug,
      title: `${company.ticker} now fails your check: ${lowerFirst(describeThesis(t))}`,
      detail: observedSentence(t, observed),
      date: null,
      tone: 'negative',
      sourceUrl: null,
    });
  }

  const held = new Set(portfolio.positions.map((p) => p.ticker.toUpperCase()));
  const follows = new Set(portfolio.follows);
  const authorOf = authorsByCall(store);
  const firstDay = since.toISOString().slice(0, 10);
  const seen = new Set<string>();
  for (const e of events) {
    if (e.date < firstDay || seen.has(e.id)) continue;
    const isHeld = held.has(e.ticker.toUpperCase());
    const author = authorOf.get(callIdOf(e.id));
    if (!isHeld && !(author && follows.has(author))) continue;
    seen.add(e.id);
    alerts.push({
      key: e.id,
      kind: isHeld ? 'stock' : 'author',
      ticker: e.ticker,
      companySlug: e.companySlug,
      title: e.title,
      detail: e.detail,
      date: e.date,
      tone: e.tone,
      sourceUrl: e.sourceUrl,
    });
  }
  return alerts;
}

/**
 * Recorded checks that no longer fail, or whose rule was changed or removed. Forgetting them lets
 * the next failure through. A missing figure is not a recovery, so those stay on record.
 */
export function settledThesisKeys(portfolio: Portfolio, store: AlertStore, delivered: Iterable<string>): string[] {
  const companies = new Map(store.companies.map((c) => [c.ticker.toUpperCase(), c]));
  const open = new Set(
    portfolio.theses
      .filter((t) => gradeUserThesis(t, companies.get(t.ticker.toUpperCase())).status !== 'holds')
      .map(thesisKey)
  );
  return [...delivered].filter((key) => key.startsWith('thesis:') && !open.has(key));
}

const SECTIONS: { kind: AlertItem['kind']; title: string }[] = [
  { kind: 'check', title: 'Your checks' },
  { kind: 'stock', title: 'Your stocks' },
  { kind: 'author', title: 'Authors you follow' },
];

export function alertRow(a: AlertItem): EmailRow {
  return {
    ticker: a.ticker,
    title: clip(a.title, 160),
    detail: withStop(clip(a.detail, 220)),
    note: a.date ? shortDay(a.date) : undefined,
    tone: a.tone,
    url: `${SITE_URL}/stocks/${encodeURIComponent(a.companySlug)}`,
    source: a.sourceUrl ? { label: 'See the source', url: a.sourceUrl } : null,
  };
}

/** Shared by the alert email and the personal part of the weekly one. */
export function alertSections(alerts: AlertItem[]): { title: string; rows: EmailRow[] }[] {
  let left = MAX_ROWS;
  return SECTIONS.flatMap(({ kind, title }) => {
    const rows = alerts.filter((a) => a.kind === kind).slice(0, left).map(alertRow);
    left -= rows.length;
    return rows.length ? [{ title, rows }] : [];
  });
}

export function renderAlertEmail(
  alerts: AlertItem[],
  options: { unsubscribeUrl: string; postalAddress?: string | null }
): RenderedEmail {
  const tickers = [...new Set(alerts.map((a) => a.ticker))];
  const others = tickers.length - 2;
  const subject =
    alerts.length === 1
      ? clip(alerts[0].title, 110)
      : `${alerts.length} updates: ${tickers.slice(0, 2).join(', ')}${others > 0 ? ` and ${others} more` : ''}`;
  const heading = alerts.length === 1 ? 'One update on your list' : `${alerts.length} updates on your list`;
  const sections = alertSections(alerts);
  const shown = sections.reduce((n, s) => n + s.rows.length, 0);
  const rest = alerts.length > shown ? `${alerts.length - shown} more are waiting on your portfolio page.` : '';
  const url = `${SITE_URL}/portfolio`;
  const footer = {
    reason: 'You get this because alerts are switched on in your StockPitches account.',
    unsubscribeUrl: options.unsubscribeUrl,
    postalAddress: options.postalAddress,
  };
  return {
    subject: oneLine(subject),
    html: frame({
      subject,
      preheader: clip(alerts.map((a) => a.title).join('. '), 140),
      heading,
      body: `${paragraph('This is what changed since our last email.')}${sections
        .map((s) => sectionTitle(s.title) + rowsHtml(s.rows))
        .join('')}${rest ? paragraph(rest) : ''}${button('Open my portfolio', url)}`,
      footer,
    }),
    text: textFrame(
      heading,
      [...sections.map((s) => `${s.title}\n\n${rowsText(s.rows)}`), rest, `Your portfolio: ${url}`],
      footer
    ),
  };
}
