import type { FeedEvent } from '@/engine/events';
import { FREE_LIMITS } from '@/lib/plans';

/** New calls are public the moment they are listed. The signals derived from them are what Pro gets early. */
const ALWAYS_PUBLIC = new Set<FeedEvent['type']>(['new_call', 'short_report']);

/** Counted back from the last data update, so a late update never makes the free delay longer. */
export function freeCutoff(asOf: string): string {
  return new Date(Date.parse(asOf) - FREE_LIMITS.signalDelayDays * 86_400_000).toISOString().slice(0, 10);
}

export function visibleEvents(events: FeedEvent[], isPro: boolean, cutoff: string): FeedEvent[] {
  return isPro ? events : events.filter((e) => ALWAYS_PUBLIC.has(e.type) || e.date <= cutoff);
}
