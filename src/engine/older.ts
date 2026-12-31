import type { RecordedCall } from '@/engine/track-record';
import type { CallDirection, HorizonKey, HorizonReturn } from '@/lib/types';

/** A post from before our feeds began. Someone read the headline and wrote down the side, before any price was looked up. */
export interface OlderPost {
  author: string;
  ticker: string;
  side: CallDirection;
  at: string;
  title: string;
  url: string;
  paid: boolean;
}

export interface OlderCall extends OlderPost {
  id: string;
  name: string;
  /** Null when no price exists any more, mostly because the company was bought or delisted. */
  result: {
    entryDate: string;
    lastDate: string;
    sessions: number;
    returnPct: number;
    benchmarkPct: number;
    alphaPct: number;
    benchmark: string;
    horizons: Partial<Record<HorizonKey, HorizonReturn>>;
  } | null;
}

/** The same key a newer call gets, so one author, stock and side can never count twice. */
export const olderId = (p: Pick<OlderPost, 'author' | 'ticker' | 'side'>) => `${p.author}-${p.ticker}-${p.side}`.toLowerCase();

/** The first post on a stock and side is the call. Later ones are updates. */
export function firstPosts(posts: OlderPost[]): OlderPost[] {
  const first = new Map<string, OlderPost>();
  for (const p of [...posts].sort((a, b) => a.at.localeCompare(b.at))) if (!first.has(olderId(p))) first.set(olderId(p), p);
  return [...first.values()];
}

/**
 * Everything a record is made of. Where an older post came first, the call is measured from it, so the
 * newer one steps aside whether that helps the author or not.
 */
export function withOlder<T extends RecordedCall & { id: string; publishedAt: string }>(
  calls: T[],
  older: OlderCall[],
  authorIds: Map<string, string>
): RecordedCall[] {
  const newer = new Map(calls.map((c) => [c.id, c]));
  const kept: RecordedCall[] = [];
  const replaced = new Set<string>();
  for (const o of older) {
    const same = newer.get(o.id);
    const authorId = authorIds.get(o.author);
    if (!authorId || (same && same.publishedAt < o.at && same.status === 'scored')) continue;
    // A first post we cannot price must not wipe out a later one that we can.
    if (same && !o.result) continue;
    replaced.add(o.id);
    kept.push({
      authorId,
      ticker: o.ticker,
      companySlug: o.ticker.toLowerCase(),
      status: o.result ? 'scored' : 'entry_unverified',
      returnPct: o.result?.returnPct ?? null,
      alphaPct: o.result?.alphaPct ?? null,
      horizons: o.result?.horizons ?? {},
    });
  }
  return [...calls.filter((c) => !replaced.has(c.id)), ...kept];
}
