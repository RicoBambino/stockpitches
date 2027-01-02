import type { Call, Company, DailyBar, ThesisClaim } from '@/lib/types';
import { signed } from '@/engine/calls';
import { WARNING_KINDS, type FilingNote, type NoteKind } from '@/engine/filing-notes';
import type { FinancialHistory } from '@/engine/financial-history';
import { coverWords, dividendChange, paidPct, readDividend } from '@/engine/dividend';
import { INDEX_FUNDS, sameHolder, type StakeFile } from '@/engine/owners';
import type { RiskRecord } from '@/engine/risk-factors';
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
  | 'big_owner'
  | 'dividend'
  | 'risk_change'
  | 'before_results'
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
  big_owner: 'Big owners',
  dividend: 'Dividends',
  risk_change: 'Annual reports',
  before_results: 'Before results',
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
const PARTS: Partial<Record<EventType, string>> = {
  results: '#results',
  warning: '#news',
  company_news: '#news',
  big_owner: '#owners',
  dividend: '#dividend',
  risk_change: '#risks',
  before_results: '#before',
};
export const eventPath = (e: Pick<FeedEvent, 'companySlug'> & { type?: EventType }) =>
  `/stocks/${encodeURIComponent(e.companySlug)}${(e.type && PARTS[e.type]) ?? ''}`;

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
  dividend: (n) => `${n} announced a dividend`,
  outlook: (n) => `${n} changed its forecast`,
  big_holder: (n) => `A large holder of ${n} may push for change`,
  results: (n) => `${n} announced its results`,
};

/** A foreign company gives its news a headline, not a legal heading, so we only say what it is about. */
const FOREIGN_NEWS: Partial<Record<NoteKind, string>> = {
  bankruptcy: 'an insolvency',
  restated: 'restating its accounts',
  debt: 'its debt',
  delisting: 'its stock listing',
  auditor: 'its auditor',
  share_sale: 'selling shares',
  impairment: 'the value of its assets',
  merger: 'a takeover or a merger',
  deal: 'a purchase or a sale',
  layoffs: 'a restructuring',
  leadership: 'its top executives',
  board: 'its board',
  dividend: 'its dividend',
  outlook: 'its forecast',
};
export const noteTitle = (name: string, note: Pick<FilingNote, 'kind' | 'form' | 'amount' | 'says'>): string => {
  // Many report their sales every month, which is not the same as results.
  if (note.form === '6-K' && note.kind === 'results') return `${name} published new figures`;
  const about = note.form === '6-K' && FOREIGN_NEWS[note.kind];
  return about ? `${name} published news about ${about}` : NOTE_TITLES[note.kind](name, note);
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
      title: noteTitle(company.name, n),
      detail: n.says ?? (n.kind === 'results' ? 'The press release is attached to the filing. The full figures follow in the quarterly report.' : 'The filing has the details.'),
      // Companies change auditors and issue shares for ordinary reasons too.
      tone: isWarning && n.kind !== 'auditor' && n.kind !== 'private_sale' ? 'negative' : 'neutral',
      sourceUrl: n.url,
    });
  }
  return events;
}

/** A report that shows a dividend was cut, is no longer paid for, or is paid for again. */
export function buildDividendEvents(company: Company, history: FinancialHistory | null, since: string): FeedEvent[] {
  if (!history) return [];
  return history.periods.flatMap((p, i): FeedEvent[] => {
    if (!p.filed || p.filed < since) return [];
    const view = readDividend(company, { ...history, periods: history.periods.slice(0, i + 1) });
    const change = view && dividendChange(view);
    if (!view || !change) return [];
    const { now, before, perShare } = view;
    const last = before && paidPct(before);
    return [
      {
        ticker: company.ticker,
        companySlug: company.slug,
        companyName: company.name,
        id: `dividend:${company.ticker}:${p.end}`,
        type: 'dividend',
        date: p.filed,
        title:
          change === 'cut'
            ? `${company.name} cut its dividend`
            : change === 'uncovered'
              ? `${company.name} no longer earns its dividend`
              : `${company.name} earns its dividend again`,
        detail:
          change === 'cut'
            ? `It paid ${perShare!.now} a share, down from ${perShare!.yearAgo} a year earlier.`
            : `${coverWords(view, now)} over twelve months${last !== null ? `, against ${last}% a report earlier` : ''}.`,
        tone: change === 'covered_again' ? 'positive' : 'negative',
        sourceUrl: null,
      },
    ];
  });
}

/** Holders of more than 5% who came, left or moved by a point or more. Index funds move with the index, so they are left out. */
export function buildOwnerEvents(company: Company, file: StakeFile | undefined, since: string): FeedEvent[] {
  const stakes = file?.stakes ?? [];
  return stakes.flatMap((s, i): FeedEvent[] => {
    if (s.filed < since || INDEX_FUNDS.test(s.who)) return [];
    const before = stakes.slice(i + 1).find((x) => sameHolder(x, s));
    const name = company.name;
    let title: string | null = null;
    let detail = '';
    // A holder can file a first notice twice, for two of its companies or on two days.
    if (s.first && s.pct >= 5 && !(before && before.pct >= 5)) {
      // The first filing of someone who wants a say is already among the company news.
      if (s.active) return [];
      title = `${s.who} now owns ${s.pct}% of ${name}`;
      detail = 'Anyone who passes 5% has to say so. This holder says it does not want to run the company.';
    } else if (before && before.pct >= 5 && s.pct < 5) {
      title = `${s.who} cut its stake in ${name} below 5%`;
      detail = `It went from ${before.pct}% to ${s.pct}%, and no longer has to report every change.`;
    } else if (before && Math.abs(s.pct - before.pct) >= 1) {
      title = `${s.who} ${s.pct > before.pct ? 'raised' : 'cut'} its stake in ${name} to ${s.pct}%`;
      detail = `It was ${before.pct}% before.`;
    } else if (s.asks && s.asks !== before?.asks) {
      title = `${s.who}, who owns ${s.pct}% of ${name}, has made a move`;
    }
    if (!title) return [];
    return [
      {
        ticker: company.ticker,
        companySlug: company.slug,
        companyName: name,
        id: `owner:${s.id}`,
        type: 'big_owner',
        date: s.filed,
        title,
        detail: s.asks ? `${detail ? `${detail} ` : ''}In its own words: “${s.asks}”` : detail,
        tone: 'neutral',
        sourceUrl: s.url,
      },
    ];
  });
}

/** Rewriting a few sentences is routine. A tenth of the section is not. */
const MUCH_NEW_PCT = 10;

export function buildRiskEvents(company: Company, record: RiskRecord | undefined, since: string): FeedEvent[] {
  const change = record?.change;
  if (!change || change.now.filed < since || !change.counts.added || change.newPct < MUCH_NEW_PCT) return [];
  const n = change.counts.added;
  return [
    {
      ticker: company.ticker,
      companySlug: company.slug,
      companyName: company.name,
      id: `risks:${record.id}`,
      type: 'risk_change',
      date: change.now.filed,
      title: `${company.name} added ${n === 1 ? 'a new risk' : `${n} new risks`} to its annual report`,
      detail: `${change.newPct}% of the wording is new. The longest addition: “${change.added[0]}”`,
      tone: 'neutral',
      sourceUrl: change.now.url,
    },
  ];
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
  filed: {
    historyOf: (ticker: string) => FinancialHistory | null;
    notesOf: (ticker: string) => FilingNote[];
    stakesOf?: (ticker: string) => StakeFile | undefined;
    risksOf?: (ticker: string) => RiskRecord | undefined;
    since: string;
  } = {
    historyOf: () => null,
    notesOf: () => [],
    since: '',
  }
): FeedEvent[] {
  const events: FeedEvent[] = [];
  for (const co of companies) {
    const history = filed.historyOf(co.ticker);
    events.push(
      ...buildFilingEvents(co, history, filed.notesOf(co.ticker), filed.since),
      ...buildDividendEvents(co, history, filed.since),
      ...buildOwnerEvents(co, filed.stakesOf?.(co.ticker), filed.since),
      ...buildRiskEvents(co, filed.risksOf?.(co.ticker), filed.since)
    );
  }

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
