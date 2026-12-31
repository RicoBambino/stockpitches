import { inPoints } from '@/lib/format';
import { median } from '@/engine/track-record';
import type { Author, Call, TrackRecord } from '@/lib/types';

export const MAX_AUTHORS = 3;

/** One scored call, small enough to send for every author. */
export interface AuthorDot {
  id: string;
  ticker: string;
  direction: Call['direction'];
  alphaPct: number;
}

export interface Split {
  calls: number;
  averagePct: number;
}

export interface AuthorSheet {
  slug: string;
  firm: string;
  record: TrackRecord;
  dots: AuthorDot[];
  long: Split | null;
  short: Split | null;
  /** Sectors with two or more calls, most calls first. */
  sectors: { slug: string; name: string; calls: number }[];
  /** How long the middle call has been running, in trading days. */
  middleAge: number | null;
  newest: string | null;
  /** Calls whose SEC checks pass, out of those that could be graded. */
  checks: { pass: number; graded: number };
  /** Every stock the author made a call on, with the side. */
  stocks: Record<string, Call['direction'] | 'mixed'>;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export function authorSheet(author: Author, record: TrackRecord, calls: Call[]): AuthorSheet {
  const scored = calls.filter((c) => c.status === 'scored' && c.alphaPct !== null);
  const split = (direction: Call['direction']): Split | null => {
    const list = scored.filter((c) => c.direction === direction).map((c) => c.alphaPct!);
    return list.length ? { calls: list.length, averagePct: round1(list.reduce((s, v) => s + v, 0) / list.length) } : null;
  };
  const sectors = new Map<string, { slug: string; name: string; calls: number }>();
  const stocks: AuthorSheet['stocks'] = {};
  for (const c of calls) {
    const s = sectors.get(c.sectorSlug) ?? { slug: c.sectorSlug, name: c.sector, calls: 0 };
    s.calls += 1;
    sectors.set(c.sectorSlug, s);
    stocks[c.ticker] = stocks[c.ticker] && stocks[c.ticker] !== c.direction ? 'mixed' : c.direction;
  }
  const graded = calls.filter((c) => c.health !== 'pending_filings');
  const age = median(scored.map((c) => c.sessionsOpen));
  return {
    slug: author.slug,
    firm: author.firm,
    record,
    dots: scored.map((c) => ({ id: c.id, ticker: c.ticker, direction: c.direction, alphaPct: c.alphaPct! })),
    long: split('long'),
    short: split('short'),
    sectors: [...sectors.values()]
      .filter((s) => s.calls > 1)
      .sort((a, b) => b.calls - a.calls)
      .slice(0, 3),
    middleAge: age === null ? null : Math.round(age),
    newest: calls[0]?.publishedAt ?? null,
    checks: { pass: graded.filter((c) => c.health === 'intact' || c.health === 'played_out').length, graded: graded.length },
    stocks,
  };
}

/** Authors from the address, in order, without repeats or strangers. */
export function parseAuthors(text: string | null, sheets: AuthorSheet[]): AuthorSheet[] {
  const slugs = [...new Set((text ?? '').toLowerCase().split(','))];
  return slugs.flatMap((slug) => sheets.find((s) => s.slug === slug) ?? []).slice(0, MAX_AUTHORS);
}

/**
 * Says who is ahead, and whether the gap means anything. Two hit rates whose likely ranges overlap
 * cannot be told apart yet.
 */
export function compareWords(sheets: AuthorSheet[]): string | null {
  const scored = sheets.filter((s) => s.record.avgAlphaPct !== null);
  if (scored.length < 2) return null;
  const [first, second] = [...scored].sort((a, b) => b.record.avgAlphaPct! - a.record.avgAlphaPct!);
  const gap = round1(first.record.avgAlphaPct! - second.record.avgAlphaPct!);
  if (gap === 0) return `${first.firm} and ${second.firm} are level on average.`;
  const lead = `${first.firm} is ahead by ${inPoints(gap)} a call.`;
  const settled = scored.every(
    (s) =>
      s === first ||
      first.record.hitRateLowPct! > s.record.hitRateHighPct! ||
      s.record.hitRateLowPct! > first.record.hitRateHighPct!
  );
  if (settled) return lead;
  const counts = scored.map((s) => s.record.scoredCalls);
  const few = Math.min(...counts);
  return `${lead} With ${few === 1 ? 'one scored call' : `${few} scored calls`} on one side, that can still be luck.`;
}

/** Stocks at least two of them made a call on. */
export function sharedStocks(
  sheets: AuthorSheet[]
): { ticker: string; sides: { firm: string; side: Call['direction'] | 'mixed' }[] }[] {
  const tickers = [...new Set(sheets.flatMap((s) => Object.keys(s.stocks)))].sort();
  return tickers
    .map((ticker) => ({
      ticker,
      sides: sheets.filter((s) => s.stocks[ticker]).map((s) => ({ firm: s.firm, side: s.stocks[ticker] })),
    }))
    .filter((t) => t.sides.length > 1);
}
