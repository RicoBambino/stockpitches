import type { FeedEvent } from '@/engine/events';
import { SITE_URL } from '@/lib/format';
import { callIdOf } from '@/lib/inbox';
import { getCalls, getEvents, getLiveStore } from '@/lib/repository';
import { rssResponse, toRss, type RssItem } from '@/lib/rss';
import { freeCutoff, visibleEvents } from '@/lib/signals';

const MAX_ITEMS = 50;

function toItem(e: FeedEvent, calls: Set<string>): RssItem {
  const call = callIdOf(e.id);
  return {
    id: e.id,
    title: e.title,
    detail: e.detail,
    url: `${SITE_URL}${calls.has(call) ? `/calls/${encodeURIComponent(call)}` : `/stocks/${e.companySlug}`}`,
    date: e.date,
  };
}

/** A feed anyone can follow. It carries what any visitor sees on the site, with the same delay. */
export function publicFeed(feed: { title: string; description: string; path: string; self: string; keep: (e: FeedEvent) => boolean }) {
  const { lastUpdatedAt } = getLiveStore();
  const calls = new Set(getCalls().map((c) => c.id));
  const items = visibleEvents(getEvents(), false, freeCutoff(lastUpdatedAt))
    .filter(feed.keep)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_ITEMS)
    .map((e) => toItem(e, calls));
  return rssResponse(toRss({ ...feed, updatedAt: lastUpdatedAt, items }));
}
