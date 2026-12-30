import type { Call, Company, DailyBar, ThesisClaim } from '@/lib/types';
import { signed } from '@/engine/calls';

export type EventType = 'new_call' | 'short_report' | 'checks_failing' | 'insider_buying' | 'big_move' | 'target_reached';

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
}

export const EVENT_LABELS: Record<EventType, string> = {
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

/** Everything that changed, dated by when it happened rather than when we noticed. */
export function buildEvents(
  calls: Call[],
  companies: Company[],
  claims: ThesisClaim[],
  dailyPrices: Record<string, DailyBar[]>
): FeedEvent[] {
  const events: FeedEvent[] = [];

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
      });
    }
    if (c.targetPrice && c.direction === 'long' && c.targetPrice > c.entryPrice) {
      const hit = bars.find((b) => b.high >= c.targetPrice!);
      if (hit) {
        events.push({
          ...base,
          id: `target:${c.id}`,
          type: 'target_reached',
          date: hit.date,
          title: `${c.companyName} reached ${c.authorFirm}’s $${c.targetPrice} target`,
          detail: `Entry was $${c.entryPrice} on ${c.entryDate}.`,
          tone: 'positive',
          sourceUrl: null,
        });
      }
    }
  }

  const callTickers = new Set(calls.map((c) => c.companyId));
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
      });
    }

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
        ...base,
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
  }

  return events.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
