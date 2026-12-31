import type { Call, Company, DailyBar, ThesisClaim } from '@/lib/types';
import { signed } from '@/engine/calls';
import { WARNING_KINDS, type FilingNote, type NoteKind } from '@/engine/filing-notes';
import type { FinancialHistory } from '@/engine/financial-history';
import { isFinancialCompany } from '@/engine/plausibility';
import { describeFlips, reportsSince } from '@/engine/results-report';

export type EventType =
  | 'warning'
  | 'results'
  | 'company_news'
  | 'new_call'
  | 'short_report'
  | 'checks_failing'
  | 'insider_buying'
  | 'big_move'
  | 'target_reached';

export interface FeedEvent {
  id: string;
  type: EventType;
  /** YYYY-MM-DD */
  date: string;
  ticker: string;
  companySlug: string;
  companyName: string;
  title: string;
  detail: string;
  tone: 'positive' | 'negative' | 'neutral';
  sourceUrl: string | null;
  /** About a short, where good for the call is bad for an owner. */
  ofShort?: true;
}

export const EVENT_LABELS: Record<EventType, string> = {
  warning: 'Warning',
  results: 'Results',
  company_news: 'Company news',
  new_call: 'New call',
  short_report: 'Short report',
  checks_failing: 'Checks failing',
  insider_buying: 'Insider buying',
  big_move: 'Big move',
  target_reached: 'Target reached',
};

const MOVE_PCT = 25;
const MIN_INSIDER_USD = 25_000;

const usd = (v: number) =>
  v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(1)}M` : `$${Math.round(v / 1_000).toLocaleString('en-US')}K`;

const buyerName = (role: string) =>
  !role ? 'An insider' : /10%/.test(role) ? 'A 10% owner' : /^director$/i.test(role) ? 'A director' : role;

/** The part of the stock page that an event is about. */
export const eventPath = (e: Pick<FeedEvent, 'companySlug'> & { type?: EventType }) =>
  `/stocks/${encodeURIComponent(e.companySlug)}${e.type === 'results' ? '#results' : e.type === 'warning' || e.type === 'company_news' ? '#news' : ''}`;

/** Notes that can turn into shares fall under the same heading, but not one share has been issued yet. */
const isDebt = (says: string | null) =>
  /\bnotes\b/i.test(says ?? '') &&
  (/\b(?:upon conversion of|holders may convert)\b/i.test(says!) || (/\bprincipal amount\b/i.test(says!) && !/\b(?:exchange|shares)\b/i.test(says!)));

/** What a kind of filing means, in words that stay true whatever the details are. */
export const NOTE_TITLES: Record<NoteKind, (name: string, note: Pick<FilingNote, 'form' | 'amount' | 'says'>) => string> = {
  bankruptcy: (n) => `${n} reports a bankruptcy filing`,
  restated: (n) => `${n} says earlier financial reports can no longer be relied on`,
  debt: (n) => `${n} reports a problem with its debt`,
  late: (n, { form }) => `${n} is late with its ${form.includes('10-K') ? 'annual' : 'quarterly'} report`,
  delisting: (n) => `${n} reports a problem with its stock listing`,
  auditor: (n) => `${n} is changing its auditor`,
  share_sale: (n, { amount }) => `${n} is selling ${amount?.endsWith('shares') ? `${amount.replace(/ shares$/, '')} new shares` : amount ? `${amount} of new shares` : 'new shares'}`,
  private_sale: (n, { says }) => (isDebt(says) ? `${n} sold notes that can turn into shares` : `${n} issued shares outside a public offering`),
  impairment: (n) => `${n} is writing down the value of assets`,
  merger: (n) => `${n} signed a merger agreement`,
  control: (n) => `${n} reports a change of control`,
  layoffs: (n) => `${n} is restructuring`,
  leadership: (n) => `${n} reports a change among its top executives`,
  board: (n) => `${n} reports a change on its board`,
  deal: (n) => `${n} completed a purchase or a sale`,
  big_holder: (n) => `A large holder of ${n} may push for change`,
  results: (n) => `${n} announced its results`,
};

/** A month of results without the report itself yet. After that the report says it better. */
const RELEASE_COVERS_DAYS = 45;

/** One company's filings and reports of the past year. Works for any company, pitched or not. */
export function buildFilingEvents(company: Company, history: FinancialHistory | null, notes: FilingNote[], since: string): FeedEvent[] {
  const base = { ticker: company.ticker, companySlug: company.slug, companyName: company.name };
  const reports = reportsSince(history, since, isFinancialCompany(company));
  const events = reports.map(
    (r): FeedEvent => ({
      ...base,
      id: `report:${company.ticker}:${r.end}`,
      type: 'results',
      date: r.filedAt,
      title: `${company.name} reported: ${r.headline}`,
      detail: describeFlips(r),
      tone: r.flipped.some((c) => c.after === 'fail') ? 'negative' : r.flipped.length ? 'positive' : 'neutral',
      sourceUrl: null,
    })
  );
  const reportFollows = (day: string) =>
    reports.some((r) => r.filedAt >= day && Date.parse(r.filedAt) - Date.parse(day) <= RELEASE_COVERS_DAYS * 86_400_000);
  for (const n of notes) {
    if (n.filedAt < since || (n.kind === 'results' && reportFollows(n.filedAt))) continue;
    const isWarning = WARNING_KINDS.has(n.kind);
    events.push({
      ...base,
      id: `filing:${n.id}`,
      type: n.kind === 'results' ? 'results' : isWarning ? 'warning' : 'company_news',
      date: n.filedAt,
      title: NOTE_TITLES[n.kind](company.name, n),
      detail: n.says ?? (n.kind === 'results' ? 'The press release is attached to the filing. The full figures follow in the quarterly report.' : 'The filing has the details.'),
      // Companies change auditors and issue shares for ordinary reasons too.
      tone: isWarning && n.kind !== 'auditor' && n.kind !== 'private_sale' ? 'negative' : 'neutral',
      sourceUrl: n.url,
    });
  }
  return events;
}

/** Open-market buying large enough to matter, one event per fortnight. */
export function buildInsiderEvents(co: Company): FeedEvent[] {
  const events: FeedEvent[] = [];
  // Group purchases made within the same fortnight so a program shows up as one event.
  const buys = (co.insiderTrades ?? [])
    .filter((t) => t.transactionType === 'buy' && t.valueUsd > 0)
    .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));
  while (buys.length) {
    const newest = buys[0];
    const cutoff = new Date(Date.parse(newest.transactionDate) - 14 * 86_400_000).toISOString().slice(0, 10);
    const group = buys.filter((t) => t.transactionDate >= cutoff);
    buys.splice(0, group.length);
    const total = group.reduce((s, t) => s + t.valueUsd, 0);
    if (total < MIN_INSIDER_USD) continue;
    const people = [...new Set(group.map((t) => t.insiderName))];
    events.push({
      ticker: co.ticker,
      companySlug: co.slug,
      companyName: co.name,
      id: `insider:${co.id}:${newest.transactionDate}`,
      type: 'insider_buying',
      date: newest.transactionDate,
      title:
        people.length > 1
          ? `${people.length} insiders bought ${usd(total)} of ${co.name}`
          : `${buyerName(newest.insiderRole)} bought ${usd(total)} of ${co.name}`,
      detail: `${people.slice(0, 3).join(', ')} on the open market, reported on SEC Form 4.`,
      tone: 'positive',
      sourceUrl: newest.filingUrl,
    });
  }
  return events;
}

/** Everything that changed, dated by when it happened rather than when we noticed. */
export function buildEvents(
  calls: Call[],
  companies: Company[],
  claims: ThesisClaim[],
  dailyPrices: Record<string, DailyBar[]>,
  filed: { historyOf: (ticker: string) => FinancialHistory | null; notesOf: (ticker: string) => FilingNote[]; since: string } = {
    historyOf: () => null,
    notesOf: () => [],
    since: '',
  }
): FeedEvent[] {
  const events: FeedEvent[] = [];
  for (const co of companies) events.push(...buildFilingEvents(co, filed.historyOf(co.ticker), filed.notesOf(co.ticker), filed.since));

  for (const c of calls) {
    const base = { ticker: c.ticker, companySlug: c.companySlug, companyName: c.companyName };
    events.push({
      ...base,
      id: `call:${c.id}`,
      type: c.direction === 'short' ? 'short_report' : 'new_call',
      date: c.publishedAt.slice(0, 10),
      title: `${c.authorFirm} ${c.direction === 'short' ? 'published a short case on' : 'pitched'} ${c.companyName}`,
      detail: c.headline,
      tone: c.direction === 'short' ? 'negative' : 'neutral',
      sourceUrl: c.sourceUrl,
    });

    if (!c.entryDate || !c.entryPrice) continue;
    const bars = (dailyPrices[c.ticker] ?? []).filter((b) => b.date >= c.entryDate!);
    const crossed = bars.find(
      (b) => Math.abs(signed(c.direction, (b.adjClose / c.entryPrice! - 1) * 100)) >= MOVE_PCT
    );
    if (crossed) {
      const move = signed(c.direction, (crossed.adjClose / c.entryPrice - 1) * 100);
      events.push({
        ...base,
        id: `move:${c.id}`,
        type: 'big_move',
        date: crossed.date,
        title: `${c.authorFirm}’s ${c.direction} on ${c.companyName} moved ${move >= 0 ? 'up' : 'down'} ${MOVE_PCT}%`,
        detail: `First close more than ${MOVE_PCT}% ${move >= 0 ? 'in favor of' : 'against'} the call, ${bars.indexOf(crossed) + 1} sessions after entry.`,
        tone: move >= 0 ? 'positive' : 'negative',
        sourceUrl: null,
        ...(c.direction === 'short' && { ofShort: true }),
      });
    }
    const target = c.targets.find((t) => t.kind === 'target' && t.reachedOn);
    if (target) {
      events.push({
        ...base,
        id: `target:${c.id}`,
        type: 'target_reached',
        date: target.reachedOn!,
        title: `${c.companyName} reached ${c.authorFirm}’s $${target.low} target`,
        detail: `Entry was $${c.entryPrice} on ${c.entryDate}.`,
        tone: 'positive',
        sourceUrl: null,
        ...(c.direction === 'short' && { ofShort: true }),
      });
    }
  }

  const callTickers = new Set(calls.map((c) => c.companyId));
  const pitchedLong = new Set(calls.filter((c) => c.direction === 'long').map((c) => c.companyId));
  for (const co of companies) {
    if (!callTickers.has(co.id)) continue;
    const base = { ticker: co.ticker, companySlug: co.slug, companyName: co.name };

    const failing = new Map<string, ThesisClaim>();
    for (const cl of claims) {
      if (cl.companyId === co.id && cl.status === 'broken' && cl.latestFilingDate) failing.set(cl.statement, cl);
    }
    if (failing.size >= 2) {
      const list = [...failing.values()];
      events.push({
        ...base,
        id: `checks:${co.id}:${list[0].latestFilingDate}`,
        type: 'checks_failing',
        date: list[0].latestFilingDate!,
        title: `${co.name} fails ${failing.size} checks in its latest filing`,
        detail: list.map((c) => c.latestEvidenceSummary).filter(Boolean).slice(0, 2).join(' '),
        tone: 'negative',
        sourceUrl: list[0].latestFilingUrl,
        ...(!pitchedLong.has(co.id) && { ofShort: true }),
      });
    }

    events.push(...buildInsiderEvents(co));
  }

  return events.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
