import { EVENT_LABELS, type EventType, type FeedEvent } from '@/engine/events';
import type { Setup, SetupRow } from '@/engine/setups';
import { alertSections } from '@/lib/alerts';
import {
  button,
  clip,
  frame,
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
import type { AlertItem } from '@/lib/inbox';

export const DIGEST_DAYS = 7;
const ROWS_PER_GROUP = 5;
const DAY_MS = 86_400_000;

export interface DigestPick {
  setupTitle: string;
  row: SetupRow;
}

export interface DigestContent {
  /** First and last day covered, YYYY-MM-DD. */
  from: string;
  to: string;
  events: FeedEvent[];
  picks: DigestPick[];
}

const GROUPS: { title: string; types: EventType[] }[] = [
  { title: 'Warnings from filings', types: ['warning'] },
  { title: 'New pitches', types: ['new_call'] },
  { title: 'Short reports', types: ['short_report'] },
  { title: 'Failing checks', types: ['checks_failing'] },
  { title: 'Results', types: ['results'] },
  { title: 'Insider buying', types: ['insider_buying'] },
  { title: 'Milestones', types: ['big_move', 'target_reached'] },
];

export function buildDigest(events: FeedEvent[], setups: Setup[], now: Date): DigestContent {
  const day = (daysAgo: number) => new Date(now.getTime() - daysAgo * DAY_MS).toISOString().slice(0, 10);
  // Seven whole days ending yesterday: posts from the rest of today belong to next week's email.
  const from = day(DIGEST_DAYS);
  const to = day(1);
  const filled = setups.filter((s) => s.rows.length > 0);
  // Two setups a week, moving on each time, so every one gets its turn.
  const week = Math.floor(now.getTime() / (DIGEST_DAYS * DAY_MS));
  const picks: DigestPick[] = [];
  for (let i = 0; i < filled.length && picks.length < 2; i++) {
    const setup = filled[(week * 2 + i) % filled.length];
    const row = setup.rows[0];
    if (picks.some((p) => p.row.ticker === row.ticker)) continue;
    picks.push({ setupTitle: setup.title, row });
  }
  return { from, to, events: events.filter((e) => e.date >= from && e.date <= to), picks };
}

/** A failing check stays that way for months, and a reminder has its own email. */
const isNews = (a: AlertItem) => a.kind !== 'check' && a.kind !== 'note';

/** Setups change slowly and failing checks repeat, so only dated events count as news. */
export function digestHasNews(content: DigestContent, personal: AlertItem[] = []): boolean {
  return content.events.length > 0 || personal.some(isNews);
}

const eventRow = (e: FeedEvent): EmailRow => ({
  ticker: e.ticker,
  title: clip(e.title, 160),
  detail: withStop(clip(e.detail, 200)),
  note: shortDay(e.date),
  tone: e.tone,
  url: `${SITE_URL}/stocks/${encodeURIComponent(e.companySlug)}`,
  source: e.sourceUrl ? { label: 'See the source', url: e.sourceUrl } : null,
});

const pickRow = ({ setupTitle, row }: DigestPick): EmailRow => ({
  ticker: row.ticker,
  title: clip(row.companyName, 120),
  detail: withStop(clip(row.why, 220)),
  note: setupTitle,
  tone: 'neutral',
  url: `${SITE_URL}/stocks/${encodeURIComponent(row.companySlug)}`,
});

const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

function subjectFor(content: DigestContent, personal: AlertItem[]): string {
  const news = personal.filter(isNews);
  if (news.length) {
    const mine = [...new Set(news.map((a) => a.ticker))];
    return `Your week: ${list(mine.length > 3 ? [...mine.slice(0, 3), `${mine.length - 3} more`] : mine)}`;
  }
  const tickers = [...new Set(content.events.map((e) => e.ticker))];
  if (!tickers.length) return 'Your week on StockPitches';
  return `This week: ${list(tickers.length > 3 ? [...tickers.slice(0, 3), `${tickers.length - 3} more`] : tickers)}`;
}

export function renderDigest(
  content: DigestContent,
  options: {
    unsubscribeUrl: string;
    postalAddress: string | null;
    personal?: AlertItem[];
    reason?: string;
    /** The newest list of our screens. Its code is worth something only because it left the building. */
    lock?: { no: number; code: string };
  }
): RenderedEmail {
  const personal = options.personal ?? [];
  const shownAlready = new Set(personal.map((a) => a.key));
  const events = content.events.filter((e) => !shownAlready.has(e.id));
  const known = new Set(GROUPS.flatMap((g) => g.types));
  const groups = [
    ...GROUPS,
    ...(Object.keys(EVENT_LABELS) as EventType[])
      .filter((t) => !known.has(t))
      .map((t) => ({ title: EVENT_LABELS[t], types: [t] })),
  ].flatMap(({ title, types }) => {
    const all = events.filter((e) => types.includes(e.type));
    const rows = all.slice(0, ROWS_PER_GROUP).map(eventRow);
    return rows.length ? [{ title, rows, hidden: all.length - rows.length }] : [];
  });
  const hidden = groups.reduce((n, g) => n + g.hidden, 0);

  const mine = alertSections(personal);
  const sections = [...mine, ...groups];
  if (content.picks.length) sections.push({ title: 'From the setups', rows: content.picks.map(pickRow) });

  const heading = `The week of ${shortDay(content.from)} to ${shortDay(content.to)}`;
  const counts = groups.length
    ? `${events.length} ${events.length === 1 ? 'thing' : 'things'} changed across the stocks we follow.`
    : '';
  const intro = mine.length ? `Your list comes first. ${counts}`.trim() : counts || 'A quiet week.';
  const more = hidden > 0 ? `${hidden} more ${hidden === 1 ? 'change is' : 'changes are'} on the signals page.` : '';
  const sealed = options.lock
    ? `We saved this week’s screens to score them later. The code for week ${options.lock.no} is ${options.lock.code}.`
    : '';
  const subject = subjectFor(content, personal);
  const url = `${SITE_URL}/signals`;
  const footer = {
    reason: options.reason ?? 'You get this because you signed up for the weekly brief.',
    unsubscribeUrl: options.unsubscribeUrl,
    postalAddress: options.postalAddress,
  };
  return {
    subject,
    html: frame({
      subject,
      preheader: clip(sections.flatMap((s) => s.rows.map((r) => r.title)).join('. '), 140),
      heading,
      body: `${paragraph(intro)}${sections.map((s) => sectionTitle(s.title) + rowsHtml(s.rows)).join('')}${
        more ? `<div style="height:8px"></div>${paragraph(more)}` : ''
      }${sealed ? `<div style="height:8px"></div>${paragraph(sealed)}` : ''}${button('See everything that changed', url)}`,
      footer,
    }),
    text: textFrame(
      heading,
      [intro, ...sections.map((s) => `${s.title}\n\n${rowsText(s.rows)}`), more, sealed, `See everything that changed: ${url}`],
      footer
    ),
  };
}
