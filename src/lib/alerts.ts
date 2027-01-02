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
import { alertPath, type AlertItem } from '@/lib/inbox';

export const ALERT_WINDOW_DAYS = 7;
const MAX_ROWS = 20;

/** The later of a week ago and the moment the reader switched alerts on. */
export function alertsSince(now: Date, switchedOnAt: string | null): Date {
  const weekAgo = now.getTime() - ALERT_WINDOW_DAYS * 86_400_000;
  const on = switchedOnAt ? Date.parse(switchedOnAt) : NaN;
  return new Date(Number.isNaN(on) ? weekAgo : Math.max(weekAgo, on));
}

const SECTIONS: { kind: AlertItem['kind']; title: string }[] = [
  { kind: 'price', title: 'Your price alerts' },
  { kind: 'note', title: 'From your journal' },
  { kind: 'check', title: 'Your checks' },
  { kind: 'stock', title: 'Your stocks' },
  { kind: 'case', title: 'Cases you follow' },
  { kind: 'author', title: 'Authors you follow' },
  { kind: 'screen', title: 'Your screens' },
  { kind: 'market', title: 'Insiders buying together' },
];

export function alertRow(a: AlertItem): EmailRow {
  return {
    ticker: a.ticker,
    title: clip(a.title, 160),
    detail: withStop(clip(a.detail, 220)),
    note: a.date ? shortDay(a.date) : undefined,
    tone: a.tone,
    url: `${SITE_URL}${alertPath(a)}`,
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
  const rest = alerts.length > shown ? `${alerts.length - shown} more are waiting in your inbox.` : '';
  const url = `${SITE_URL}/portfolio/inbox`;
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
        .join('')}${rest ? paragraph(rest) : ''}${button('Open my inbox', url)}`,
      footer,
    }),
    text: textFrame(
      heading,
      [...sections.map((s) => `${s.title}\n\n${rowsText(s.rows)}`), rest, `Your inbox: ${url}`],
      footer
    ),
  };
}
