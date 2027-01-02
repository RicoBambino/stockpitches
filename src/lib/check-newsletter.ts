import { cacheLife } from 'next/cache';
import { LARGE_COMPANIES, toIssuer } from '@/engine/listed';
import { getActiveMarketProvider } from '@/engine/market-provider';
import {
  feedLinkIn,
  findCalls,
  readArchive,
  readFeed,
  recordOf,
  scoreCalls,
  type NewsletterCall,
  type NewsletterPost,
  type NewsletterRecord,
  type Skipped,
} from '@/engine/newsletter';
import { mayOpen } from '@/engine/robots-txt';
import { PUBLIC_RESEARCH_FEEDS, type FeedSource } from '@/engine/sources';
import { getListed } from '@/lib/outside';
import { isPublicHost, publicFetch } from '@/lib/public-fetch';
import { getAuthorBySlug, getDailyBars, getLiveStore } from '@/lib/repository';
import type { DailyBar } from '@/lib/types';

/** About two years of a weekly letter. */
const MOST_PAGES = 9;
const PAGE_SIZE = 12;
/** The newest calls count when there are more, because prices take time to fetch. */
const MOST_CALLS = 60;
const AT_ONCE = 6;
/** The share of stocks that may go without a price because the source did not answer. */
const MOST_REFUSED = 0.1;
/** Longer checks would hold up everybody else on this machine. */
const MOST_CHECKS = 3;
/** No check takes this long, so one that does has got stuck and must not keep its place. */
const MOST_MS = 90_000;
const AGENT = 'stockpitches.com reader';

export interface NewsletterCheck {
  host: string;
  name: string;
  /** Set when we follow this author already, with a longer record on their own page. */
  followed: { slug: string; firm: string } | null;
  posts: number;
  paidPosts: number;
  from: string | null;
  to: string | null;
  calls: NewsletterCall[];
  skipped: Skipped;
  record: NewsletterRecord;
}

export type CheckAnswer = { ok: true; check: NewsletterCheck } | { ok: false; reason: 'no_feed' | 'not_allowed' };

/** "https://www.name.com/p/some-post", "name.substack.com" or "substack.com/@name" to the site itself. Null when it is none of these. */
export function hostOf(typed: string): string | null {
  const text = typed.trim().slice(0, 300);
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (/^(?:www\.|open\.)?substack\.com$/.test(host)) {
    const name = url.pathname.match(/^\/(?:@|pub\/)([a-z0-9-]+)/i)?.[1];
    return name ? `${name.toLowerCase()}.substack.com` : null;
  }
  return isPublicHost(host) ? host : null;
}

const bare = (host: string) => host.replace(/^www\./, '');
const feedOf = (host: string): FeedSource | undefined =>
  PUBLIC_RESEARCH_FEEDS.find((f) => [f.websiteUrl, f.rssUrl].some((u) => bare(new URL(u).hostname) === bare(host)));

type Read = { posts: NewsletterPost[]; name: string | null };

/** Null when the site has neither an open list of posts nor a feed. Throws when it does not answer. */
async function readPosts(host: string, now: string): Promise<Read | 'not_allowed' | null> {
  const robots = await publicFetch(`https://${host}/robots.txt`);
  const rules = robots.status === 200 && !/^\s*</.test(robots.text) ? robots.text : '';
  // The site may live at www, and asking the right name at once saves a redirect on every page.
  const root = new URL(robots.url).hostname;
  const allowed = (path: string) => mayOpen(rules, path, AGENT);
  let refused = false;

  const list = (cursor: string | null) =>
    `/api/v1/archive?sort=new&limit=${PAGE_SIZE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
  if (allowed(list(null))) {
    const read: Read = { posts: [], name: null };
    let cursor: string | null = null;
    for (let i = 0; i < MOST_PAGES; i++) {
      const res = await publicFetch(`https://${root}${list(cursor)}`);
      const page = res.status === 200 ? readArchive(res.text, now) : null;
      if (!page) break;
      read.posts.push(...page.posts);
      read.name ??= page.name;
      if (!page.next) break;
      cursor = page.next;
    }
    if (read.posts.length) return read;
  } else refused = true;

  const tried = new Set<string>();
  const tryFeed = async (address: string): Promise<Read | null> => {
    const { hostname, pathname, search } = new URL(address);
    if (tried.has(address)) return null;
    tried.add(address);
    if (hostname === root && !allowed(pathname + search)) {
      refused = true;
      return null;
    }
    const res = await publicFetch(address);
    const read = res.status === 200 ? readFeed(res.text, now) : null;
    return read?.posts.length ? read : null;
  };
  const home = allowed('/') ? await publicFetch(`https://${root}/`) : null;
  const linked = home?.status === 200 ? feedLinkIn(home.text, home.url) : null;
  for (const address of [linked, `https://${root}/feed`, `https://${root}/rss/`]) {
    const read = address && (await tryFeed(address).catch(() => null));
    if (read) return read;
  }
  return refused ? 'not_allowed' : null;
}

async function pricesFor(tickers: string[], from: string): Promise<Record<string, DailyBar[]>> {
  const market = getActiveMarketProvider();
  const bars: Record<string, DailyBar[]> = {};
  const queue = [...new Set(tickers)];
  let refused = 0;
  const limit = Math.max(1, Math.floor(queue.length * MOST_REFUSED));
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let t = queue.shift(); t; t = queue.shift()) {
        const own = getDailyBars(t);
        bars[t] =
          own[0]?.date <= from
            ? own
            : await market.fetchDailyHistory(t, from, () => (refused += 1)).catch(() => ((refused += 1), []));
        // A record built on the few prices that did come would look like a verdict.
        if (refused > limit) throw new Error('No prices');
      }
    })
  );
  return bars;
}

/** The live site looks up prices for visitors only from a source whose terms allow it. */
export const checksAreOpen = () => process.env.VERCEL_ENV !== 'production' || getActiveMarketProvider().isCommercialLicensed;

let running = 0;

/** Throws when the site or the prices do not answer, so that a bad minute is never kept as the answer. */
export async function checkNewsletter(host: string): Promise<CheckAnswer> {
  'use cache';
  cacheLife('days');
  if (!checksAreOpen()) throw new Error('No licensed prices');
  if (running >= MOST_CHECKS) throw new Error('Too many checks at once');
  running += 1;
  let timer: NodeJS.Timeout | undefined;
  try {
    const tooLong = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Took too long')), MOST_MS);
    });
    const answer = await Promise.race([readAndScore(host), tooLong]);
    if (!answer.ok) cacheLife('hours');
    return answer;
  } finally {
    clearTimeout(timer);
    running -= 1;
  }
}

async function readAndScore(host: string): Promise<CheckAnswer> {
  const now = new Date().toISOString();
  const read = await readPosts(host, now);
  if (!read || read === 'not_allowed') return { ok: false, reason: read ?? 'no_feed' };
  const feed = feedOf(host);
  const listed = getListed();
  const universe = new Map([...listed].map(([t, row]) => [t, toIssuer(row)]));
  const { calls, skipped } = findCalls(read.posts, universe, feed);
  const newest = calls.slice(0, MOST_CALLS);
  const rank = new Map([...listed.keys()].map((t, i) => [t, i]));
  const own = new Map(getLiveStore().companies.map((c) => [c.ticker, c.benchmarkTicker]));
  const benchmarkOf = (t: string) => own.get(t) ?? ((rank.get(t) ?? Infinity) < LARGE_COMPANIES ? 'SPY' : 'IWM');
  const oldest = newest.at(-1)?.at;
  const from = oldest && new Date(Date.parse(oldest) - 10 * 86_400_000).toISOString().slice(0, 10);
  const bars = from ? await pricesFor([...newest.map((c) => c.ticker), ...newest.map((c) => benchmarkOf(c.ticker))], from) : {};
  if (newest.length && !newest.some((c) => bars[benchmarkOf(c.ticker)]?.length)) throw new Error('No prices for the index');
  const scored = scoreCalls(newest, bars, benchmarkOf);
  const author = feed && getAuthorBySlug(feed.authorSlug);
  const days = read.posts.map((p) => p.at).sort();
  return {
    ok: true,
    check: {
      host,
      name: feed?.authorFirm ?? read.name ?? bare(host),
      followed: author ? { slug: author.slug, firm: author.firm } : null,
      posts: read.posts.length,
      paidPosts: read.posts.filter((p) => p.paid).length,
      from: days[0] ?? null,
      to: days.at(-1) ?? null,
      calls: scored,
      skipped,
      record: recordOf(scored),
    },
  };
}
