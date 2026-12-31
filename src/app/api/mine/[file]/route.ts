import { SITE_URL } from '@/lib/format';
import { calendarEvent, noteEvent, toIcs } from '@/lib/ics';
import { alertPath, buildAlertsForUser, reachedPriceAlerts } from '@/lib/inbox';
import { openPrivateFile } from '@/lib/private-feed';
import { groupsFor } from '@/lib/market-groups';
import { storeFor } from '@/lib/outside';
import { getCalendar, getCoverageCards, getLiveStore } from '@/lib/repository';
import { rssResponse, toRss } from '@/lib/rss';
import { newScreenMatches } from '@/lib/screener';
import type { Portfolio } from '@/lib/portfolio';
import { unexpected } from '../../respond';

const FEED_DAYS = 60;
/** The address is a secret, so it must not end up in a shared cache or a search engine. */
const PRIVATE = { 'Cache-Control': 'private, max-age=900', 'X-Robots-Tag': 'noindex' };

function calendarOf(portfolio: Portfolio, now: Date): string {
  const held = new Set(portfolio.positions.map((p) => p.ticker));
  const names = new Map(getLiveStore().companies.map((c) => [c.ticker, c.name]));
  return toIcs(
    [
      ...getCalendar().filter((i) => held.has(i.ticker)).map(calendarEvent),
      ...portfolio.notes.flatMap((n) => (n.reviewOn ? [noteEvent(n, names.get(n.ticker) ?? n.ticker)] : [])),
    ],
    now
  );
}

async function inboxOf(portfolio: Portfolio, file: string, now: Date): Promise<string> {
  const { store, events } = await storeFor(portfolio);
  const since = new Date(now.getTime() - FEED_DAYS * 86_400_000);
  const alerts = buildAlertsForUser(portfolio, events, store, since, {
    reached: reachedPriceAlerts(portfolio.priceAlerts, store.dailyPrices),
    matches: newScreenMatches(portfolio.screens, getCoverageCards()),
    groups: groupsFor(portfolio),
    today: now.toISOString().slice(0, 10),
  });
  return toRss({
    title: 'Your StockPitches inbox',
    description: 'What changed on the stocks and authors you follow.',
    path: '/portfolio/inbox',
    self: `/api/mine/${file}`,
    updatedAt: store.lastUpdatedAt,
    items: alerts.map((a) => ({ id: a.key, title: a.title, detail: a.detail, url: `${SITE_URL}${alertPath(a)}`, date: a.date })),
  });
}

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  try {
    const { file } = await params;
    const found = await openPrivateFile(file);
    if (!found) return new Response('This address is not in use. Copy the current one from your alerts page.', { status: 404 });
    if (!found.reader.isPro) return new Response('Private feeds come with Pro.', { status: 403 });
    const now = new Date();
    return found.kind === 'ics'
      ? new Response(calendarOf(found.reader.portfolio, now), {
          headers: { 'Content-Type': 'text/calendar; charset=utf-8', ...PRIVATE },
        })
      : rssResponse(await inboxOf(found.reader.portfolio, file, now), PRIVATE);
  } catch (err) {
    return unexpected('private feed', err);
  }
}
