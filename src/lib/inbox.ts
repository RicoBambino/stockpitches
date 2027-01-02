import { claimsOf, isSettled } from '@/engine/case';
import type { EnrichedStore } from '@/engine/enrich';
import type { InsiderGroup } from '@/engine/insider-groups';
import { eventPath, type EventType, type FeedEvent } from '@/engine/events';
import {
  describeThesis,
  formatMetric,
  gradeUserThesis,
  THESIS_METRICS,
  type FollowedCase,
  type Note,
  type Portfolio,
  type PriceAlert,
  type UserThesis,
} from '@/lib/portfolio';
import { formatDay, formatUsdCompact } from '@/lib/format';
import type { DailyBar, ThesisClaim } from '@/lib/types';

/**
 * What a reader should hear about. The inbox, the alert email and the weekly brief all build their
 * list here, so they can never disagree.
 */
export type AlertStore = Pick<EnrichedStore, 'calls' | 'companies'> & Partial<Pick<EnrichedStore, 'claims'>>;

export interface AlertItem {
  /** Recorded once the email is accepted, so the same item is never sent twice. */
  key: string;
  kind: 'check' | 'price' | 'screen' | 'note' | 'stock' | 'case' | 'author' | 'market';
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
  /** Groups of insiders across the market, newest first. Only used for readers who asked for them. */
  groups?: MarketGroup[];
  /** Notes whose review day has come by this day are due. */
  today?: string;
  /** Leaves out the figures behind our own checks, which come with Pro. */
  freePlan?: boolean;
}

/** A group of insiders with the name of the company, which the raw filings do not carry. */
export interface MarketGroup extends InsiderGroup {
  companyName: string;
  companySlug: string;
}

/** Groups this large are worth a message. Every group is on the page. */
export const MARKET_ALERT_USD = 500_000;

/** Where an item leads. A reminder opens the note, everything else the stock. */
export const alertPath = (a: Pick<AlertItem, 'kind' | 'companySlug' | 'type'>) =>
  a.kind === 'note' ? '/portfolio/journal' : a.kind === 'market' ? `/stocks/${encodeURIComponent(a.companySlug)}#insiders` : eventPath(a);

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

export const caseKey = (item: Pick<FollowedCase, 'id'>, claim: Pick<ThesisClaim, 'id' | 'status'>) => `case:${item.id}:${claim.id}:${claim.status}`;

/** These keys describe something that stays true, so their delivery records must not expire. */
export const LASTING_KEYS = ['thesis:', 'price:', 'screen:', 'note:', 'case:'] as const;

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
  { reached = new Map(), matches = [], groups = [], today = '', freePlan = false }: AlertExtras = {}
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

  const callById = new Map(store.calls.map((c) => [c.id, c]));
  for (const item of portfolio.cases) {
    const call = callById.get(item.callId);
    if (!call) continue;
    const known = new Set(item.known);
    for (const claim of claimsOf(call, store.claims ?? [])) {
      if (!isSettled(claim) || known.has(claim.id)) continue;
      const failed = claim.status === 'broken';
      const isOpen = !freePlan || claim.origin === 'author';
      alerts.push({
        key: caseKey(item, claim),
        kind: 'case',
        ticker: call.ticker,
        companySlug: call.companySlug,
        title: `${call.authorFirm} on ${call.companyName}: “${claim.statement}” ${failed ? 'no longer holds' : 'came true'}`,
        detail: isOpen ? (claim.latestEvidenceSummary ?? 'See the call for what changed.') : 'Pro shows the figure and the filing behind it.',
        date: null,
        tone: failed ? 'negative' : 'positive',
        sourceUrl: isOpen ? claim.latestFilingUrl : null,
      });
    }
  }

  const held = new Set(portfolio.positions.map((p) => p.ticker.toUpperCase()));
  if (portfolio.marketInsiders) {
    for (const { alert, ...g } of groups) {
      // For a stock on the list the same purchases already arrive as news about that stock.
      if (!alert || alert.known < firstDay || held.has(g.ticker)) continue;
      const [first, second] = alert.people;
      alerts.push({
        key: g.id,
        kind: 'market',
        type: 'insider_buying',
        ticker: g.ticker,
        companySlug: g.companySlug,
        title: `${alert.people.length} insiders bought ${formatUsdCompact(alert.usd)} of ${g.companyName}`,
        detail: `${first.who} (${first.role}) bought ${formatUsdCompact(first.usd)} and ${second.who} (${second.role}) ${formatUsdCompact(second.usd)}, ${alert.from === alert.to ? `all on ${formatDay(alert.to)}` : `all between ${formatDay(alert.from)} and ${formatDay(alert.to)}`}.`,
        date: alert.known,
        tone: 'positive',
        sourceUrl: first.url,
      });
    }
  }

  const follows = new Set(portfolio.follows);
  const authorOf = authorsByCall(store);
  const cases = new Map(portfolio.cases.map((c) => [c.callId, c.createdAt.slice(0, 10)]));
  const seen = new Set<string>();
  for (const e of events) {
    if (e.date < firstDay || seen.has(e.id)) continue;
    const isHeld = held.has(e.ticker.toUpperCase());
    const about = callIdOf(e.id);
    const author = authorOf.get(about);
    // The call itself is not news to someone who chose to follow it.
    const isCase = cases.has(about) && e.type !== 'new_call' && e.type !== 'short_report' && e.date >= cases.get(about)!;
    if (!isHeld && !isCase && !(author && follows.has(author))) continue;
    seen.add(e.id);
    alerts.push({
      key: e.id,
      kind: isHeld ? 'stock' : isCase ? 'case' : 'author',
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
    ...portfolio.cases.flatMap((item) => {
      const call = store.calls.find((c) => c.id === item.callId);
      return call ? claimsOf(call, store.claims ?? []).map((claim) => caseKey(item, claim)) : [];
    }),
  ]);
  return [...delivered].filter((key) => LASTING_KEYS.some((p) => key.startsWith(p)) && !open.has(key));
}
