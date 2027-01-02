import { gapOf } from '@/lib/aftermath';
import { alertRow } from '@/lib/alerts';
import { button, clip, frame, oneLine, paragraph, rowsHtml, rowsText, sectionTitle, textFrame, type EmailRow, type RenderedEmail } from '@/lib/email/layout';
import { formatSignedPct, SITE_URL } from '@/lib/format';
import type { AlertAftermath } from '@/lib/aftermath';
import { afterWords, monthName, monthWords, type MonthReport } from '@/lib/month';

const MOST = 12;

const monthRow = (i: AlertAftermath): EmailRow => ({
  ...alertRow(i),
  detail: gapOf(i) === null ? alertRow(i).detail : `Since then ${i.ticker} ${formatSignedPct(i.sincePct!)}, S&P 500 ${formatSignedPct(i.indexPct!)}.`,
});

/** One page about the month that just ended. Null when nothing happened, because then there is nothing to read. */
export function renderMonthEmail(report: MonthReport, options: { unsubscribeUrl: string; postalAddress?: string | null }): RenderedEmail | null {
  if (!report.items.length) return null;
  const name = monthName(report.month);
  const words = monthWords(report);
  const subject = `${name} on your stocks: ${words}`;
  const warned = afterWords(report.bad);
  const shown = new Set(report.highlights.map((h) => h.key));
  const rest = report.items.filter((i) => !shown.has(i.key)).slice(0, MOST - shown.size);
  const sections = [
    { title: 'Still open', rows: report.open.slice(0, MOST).map(alertRow) },
    { title: 'What moved most afterwards', rows: report.highlights.map(monthRow) },
    { title: shown.size ? 'The rest of the month' : 'What changed', rows: rest.map(monthRow) },
  ].filter((s) => s.rows.length);
  const left = report.items.length - shown.size - rest.length;
  const lines = [
    `${words}.`,
    warned && `Warnings: ${warned.charAt(0).toLowerCase()}${warned.slice(1)} A handful proves little either way.`,
    report.quiet.length > 0 && `Nothing to report on ${report.quiet.slice(0, 12).join(', ')}${report.quiet.length > 12 ? ` and ${report.quiet.length - 12} more` : ''}.`,
    report.unread.length > 0 && `We have no filings for ${report.unread.slice(0, 12).join(', ')}, so we cannot say anything about ${report.unread.length === 1 ? 'it' : 'them'}.`,
  ].filter((l): l is string => Boolean(l));
  const url = `${SITE_URL}/portfolio/month?month=${report.month}`;
  const heading = `${name} on your stocks`;
  const footer = {
    reason: 'You get this once a month because alerts are switched on in your StockPitches account.',
    unsubscribeUrl: options.unsubscribeUrl,
    postalAddress: options.postalAddress,
  };
  const more = left > 0 ? `${left} more are on the page.` : '';
  return {
    subject: oneLine(subject),
    html: frame({
      subject,
      preheader: clip(report.items.map((i) => i.title).join('. '), 140),
      heading,
      body: `${lines.map(paragraph).join('')}${sections.map((s) => sectionTitle(s.title) + rowsHtml(s.rows)).join('')}${more ? paragraph(more) : ''}${button('See the whole month', url)}`,
      footer,
    }),
    text: textFrame(heading, [...lines, ...sections.map((s) => `${s.title}\n\n${rowsText(s.rows)}`), more, `The whole month: ${url}`], footer),
  };
}
