import type { EnrichedStore } from '@/engine/enrich';
import { eventPath, type EventType, type FeedEvent } from '@/engine/events';
import {
  describeThesis,
  formatMetric,
  gradeUserThesis,
  THESIS_METRICS,
  type Note,
  type Portfolio,
  type PriceAlert,
  type UserThesis,
} from '@/lib/portfolio';
import { formatDay } from '@/lib/format';
import type { DailyBar } from '@/lib/types';

/**
 * What a reader should hear about. The inbox, the alert email and the weekly brief all build their
 * list here, so they can never disagree.
 */
export type AlertStore = Pick<EnrichedStore, 'calls' | 'companies'>;

export interface AlertItem {
  /** Recorded once the email is accepted, so the same item is never sent twice. */
  key: string;
  kind: 'check' | 'price' | 'screen' | 'note' | 'stock' | 'author';
  type?: EventType;
  ticker: string;
  companySlug: string;
  title: string;
  detail: string;
  /** Null for checks and screens, which describe a state and not a dated event. */
  date: string | null;
  tone: FeedEvent['tone'];
  sourceUrl: string | null;
  ofShort?: true;
}

/** A stock that has joined one of the reader's saved screens since they last looked. */
export interface ScreenMatch {
  screenId: string;
  screenName: string;
  ticker: string;
  companySlug: string;
  companyName: string;
}

export interface AlertExtras {
  /** Price alert id to the day its price was first reached. */
  reached?: ReadonlyMap<string, string>;
  matches?: ScreenMatch[];
  /** Notes whose review day has come by this day are due. */
  today?: string;
}

/** Where an item leads. A reminder opens the note, everything else the stock. */
export const alertPath = (a: Pick<AlertItem, 'kind' | 'companySlug' | 'type'>) => (a.kind === 'note' ? '/portfolio/journal' : eventPath(a));

const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/**
 * One key per rule, not per reading: a check that keeps failing stays quiet while the number moves,
 * and changing the rule starts a new one.
 */
export const thesisKey = (t: UserThesis) => `thesis:${t.id}:${t.metric}${t.operator}${t.target}:fails`;
export const priceKey = (a: PriceAlert) => `price:${a.id}:${a.direction}${a.price}`;
/** A new review day makes a new reminder. */
export const noteKey = (n: Pick<Note, 'id' | 'reviewOn'>) => `note:${n.id}:${n.reviewOn}`;
export const isDue = (n: Pick<Note, 'reviewOn'>, today: string) => n.reviewOn !== null && n.reviewOn <= today;
export const screenKey = (m: Pick<ScreenMatch, 'screenId' | 'ticker'>) => `screen:${m.screenId}:${m.ticker}`;

/** These keys describe something that stays true, so their delivery records must not expire. */
export const LASTING_KEYS = ['thesis:', 'price:', 'screen:', 'note:'] as const;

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

export const formatPrice = (v: number) =>
  `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const describePriceAlert = (a: Pick<PriceAlert, 'direction' | 'price'>) =>
  `closes ${a.direction === 'above' ? 'at or above' : 'at or below'} ${formatPrice(a.price)}`;

/**
 * A price from an earlier day, moved to where it would stand on `now`. The printed price counts, so
 * only a split, never a dividend, puts it on a new scale.
 */
function carried(price: number, then: DailyBar, now: DailyBar): number {
  const grown = (price * now.adjClose) / then.adjClose;
  return grown / now.close > 1.4 || grown / now.close < 0.7 ? grown : now.close;
}

/** How far the price has moved since each note was written. */
export function changeSinceNotes(notes: Note[], dailyPrices: Record<string, DailyBar[]>): Record<string, number> {
  const changes: Record<string, number> = {};
  for (const n of notes) {
    const bars = dailyPrices[n.ticker] ?? [];
    const base = bars.findLast((b) => b.date <= n.createdAt.slice(0, 10));
    if (!base || !n.price) continue;
    changes[n.id] = Math.round((carried(n.price, base, bars[bars.length - 1]) / n.price - 1) * 1000) / 10;
  }
  return changes;
}

/** The first close at or past the price, counting from the day the alert was set. */
export function reachedPriceAlerts(
  alerts: PriceAlert[],
  dailyPrices: Record<string, DailyBar[]>
): Map<string, string> {
  const reached = new Map<string, string>();
  for (const a of alerts) {
    const from = a.createdAt.slice(0, 10);
    const bars = dailyPrices[a.ticker] ?? [];
    const base = bars.findLast((b) => b.date <= from);
    if (!base) continue;
    const hit = bars.find(
      (b) =>
        b.date >= from &&
        (a.direction === 'above' ? carried(a.basePrice, base, b) >= a.price : carried(a.basePrice, base, b) <= a.price)
    );
    if (hit) reached.set(a.id, hit.date);
  }
  return reached;
}

function authorsByCall(store: AlertStore): Map<string, string> {
  return new Map(store.calls.map((c) => [c.id, c.authorSlug]));
}

/** Events carry no author, but call-related ids end in the id of the call they are about. */
export const callIdOf = (eventId: string) => eventId.slice(eventId.indexOf(':') + 1);

export function buildAlertsForUser(
  portfolio: Portfolio,
  events: FeedEvent[],
  store: AlertStore,
  since: Date,
  { reached = new Map(), matches = [], today = '' }: AlertExtras = {}
): AlertItem[] {
  const companies = new Map(store.companies.map((c) => [c.ticker.toUpperCase(), c]));
  const firstDay = since.toISOString().slice(0, 10);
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

  for (const a of portfolio.priceAlerts) {
    const company = companies.get(a.ticker);
    const date = reached.get(a.id);
    if (!company || !date || date < firstDay) continue;
    alerts.push({
      key: priceKey(a),
      kind: 'price',
      ticker: company.ticker,
      companySlug: company.slug,
      title: `${company.name} closed ${a.direction === 'above' ? 'at or above' : 'at or below'} ${formatPrice(a.price)}`,
      detail: `You asked to hear about this price. The last close we have is ${formatPrice(company.currentPrice)}.`,
      date,
      tone: 'neutral',
      sourceUrl: null,
    });
  }

  for (const m of matches) {
    alerts.push({
      key: screenKey(m),
      kind: 'screen',
      ticker: m.ticker,
      companySlug: m.companySlug,
      title: `${m.companyName} now matches your screen “${m.screenName}”`,
      detail: 'It did not match the last time you looked.',
      date: null,
      tone: 'neutral',
      sourceUrl: null,
    });
  }

  for (const n of portfolio.notes) {
    const company = companies.get(n.ticker);
    if (!company || !isDue(n, today)) continue;
    alerts.push({
      key: noteKey(n),
      kind: 'note',
      ticker: company.ticker,
      companySlug: company.slug,
      title: `Time to look at ${company.name} again`,
      detail: n.text ? `You wrote: “${n.text}”` : `You wrote a note on ${formatDay(n.createdAt.slice(0, 10))} and asked for a reminder.`,
      date: n.reviewOn,
      tone: 'neutral',
      sourceUrl: null,
    });
  }

  const held = new Set(portfolio.positions.map((p) => p.ticker.toUpperCase()));
  const follows = new Set(portfolio.follows);
  const authorOf = authorsByCall(store);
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
      type: e.type,
      ticker: e.ticker,
      companySlug: e.companySlug,
      title: e.title,
      detail: e.detail,
      date: e.date,
      tone: e.tone,
      ...(e.ofShort && { ofShort: true }),
      sourceUrl: e.sourceUrl,
    });
  }
  return alerts;
}

/**
 * Recorded checks that no longer fail, price alerts and reminders that were removed, and stocks that left a screen.
 * Forgetting them lets the next one through. A missing figure is not a recovery, so those stay on record.
 */
export function settledKeys(
  portfolio: Portfolio,
  store: AlertStore,
  delivered: Iterable<string>,
  matches: ScreenMatch[] = []
): string[] {
  const companies = new Map(store.companies.map((c) => [c.ticker.toUpperCase(), c]));
  const open = new Set([
    ...portfolio.theses
      .filter((t) => gradeUserThesis(t, companies.get(t.ticker.toUpperCase())).status !== 'holds')
      .map(thesisKey),
    ...portfolio.priceAlerts.map(priceKey),
    ...portfolio.notes.map(noteKey),
    ...matches.map(screenKey),
  ]);
  return [...delivered].filter((key) => LASTING_KEYS.some((p) => key.startsWith(p)) && !open.has(key));
}
