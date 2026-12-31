import { classifyPost, companyCoreName, COMMENTARY_FIRST_AUTHOR_IDS } from '@/engine/call-classifier';
import { measureCall, MIN_SESSIONS_TO_SCORE } from '@/engine/calls';
import { extractLink, extractRawTag, extractTag, feedItems } from '@/engine/feed-xml';
import { extractIssuerFromPost, type SecIssuer } from '@/engine/sec-universe';
import type { FeedSource } from '@/engine/sources';
import { AMBIGUOUS_TICKER_STOPWORDS } from '@/engine/ticker-resolver';
import { median } from '@/engine/track-record';
import { stripHtml, tagsIn } from '@/lib/html';
import type { CallBasis, CallDirection, CoverageReason, DailyBar } from '@/lib/types';

/** Any newsletter a visitor names, held to the same rules as the authors we follow. Only public titles and summaries are read. */
export interface NewsletterPost {
  title: string;
  summary: string;
  url: string;
  at: string;
  paid: boolean;
}

export interface NewsletterCall {
  ticker: string;
  name: string;
  side: CallDirection;
  /** `stated`: the text says so. `inferred`: a write-up of one stock, which we read as a case for it. */
  basis: CallBasis;
  at: string;
  title: string;
  url: string;
  paid: boolean;
  result: { entryDate: string; returnPct: number; benchmarkPct: number; alphaPct: number; benchmark: string } | null;
}

export type SkipReason = 'no_stock' | 'unclear' | 'other' | 'closed' | 'repeat';
export type Skipped = Partial<Record<SkipReason, number>>;

const WHY: Record<CoverageReason, SkipReason> = {
  roundup: 'other',
  neutral: 'unclear',
  not_research: 'other',
  interview: 'other',
  guest: 'other',
  subject_unverified: 'no_stock',
  closed_position: 'closed',
  direction_unclear: 'unclear',
  update_only: 'unclear',
};

interface ArchivePost {
  title?: unknown;
  subtitle?: unknown;
  description?: unknown;
  truncated_body_text?: unknown;
  canonical_url?: unknown;
  post_date?: unknown;
  audience?: unknown;
  publishedBylines?: { publicationUsers?: { publication?: { id?: number; name?: string } }[] }[];
  publication_id?: number;
}

/** A headline and a summary, not a book. The page comes from a stranger. */
const MOST_TITLE = 300;
const MOST_SUMMARY = 2000;
const MOST_POSTS = 500;

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const list = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const webLink = (v: unknown) => (/^https?:\/\//i.test(text(v)) ? text(v) : '');
const dayOf = (v: unknown, now: string) => {
  const at = Date.parse(text(v));
  // A post dated in the future would be measured from a day that has not come.
  return Number.isNaN(at) || at > Date.parse(now) ? null : new Date(at).toISOString();
};

/** One page of the open list that Substack sites offer. Null when this is something else. */
export function readArchive(
  body: string,
  now: string
): { posts: NewsletterPost[]; next: string | null; name: string | null } | null {
  let page: { posts?: ArchivePost[]; nextCursor?: unknown };
  try {
    page = JSON.parse(body);
  } catch {
    return null;
  }
  if (!Array.isArray(page?.posts)) return null;
  const found = list(page.posts).slice(0, MOST_POSTS);
  const posts = found.flatMap((p): NewsletterPost[] => {
    const at = dayOf(p.post_date, now);
    const title = text(p.title).slice(0, MOST_TITLE);
    const url = webLink(p.canonical_url);
    if (!at || !title || !url) return [];
    const summary = [...new Set([p.subtitle, p.description, p.truncated_body_text].map(text).filter(Boolean))]
      .join(' ')
      .slice(0, MOST_SUMMARY);
    return [{ title, summary, url, at, paid: text(p.audience) !== 'everyone' }];
  });
  const publications = found.flatMap((p) =>
    list(p.publishedBylines).flatMap((b) =>
      list(b.publicationUsers).flatMap((u) => (u.publication?.id === p.publication_id ? [text(u.publication?.name)] : []))
    )
  );
  return { posts, next: text(page.nextCursor) || null, name: publications.find(Boolean) ?? null };
}

export function readFeed(xml: string, now: string): { posts: NewsletterPost[]; name: string | null } | null {
  if (!/<(?:rss|feed|rdf:RDF)\b/i.test(xml.slice(0, 2000))) return null;
  const posts = feedItems(xml)
    .slice(0, MOST_POSTS)
    .flatMap((block): NewsletterPost[] => {
      const at = dayOf(
        extractTag(block, 'pubDate') ||
          extractTag(block, 'published') ||
          extractTag(block, 'updated') ||
          extractTag(block, 'dc:date'),
        now
      );
      const title = extractTag(block, 'title').slice(0, MOST_TITLE);
      const url = webLink(extractLink(block));
      if (!at || !title || !url) return [];
      const summary = stripHtml(
        extractRawTag(block, 'description') || extractRawTag(block, 'summary') || extractRawTag(block, 'content:encoded')
      );
      return [
        {
          title,
          summary: summary.slice(0, 600),
          url,
          at,
          paid: /only_paid|for paid subscribers|upgrade to paid|this post is for pay/i.test(block),
        },
      ];
    });
  return { posts, name: extractTag(xml.split(/<(?:item|entry)\b/i)[0], 'title') || null };
}

/** The feed a home page points to. */
export function feedLinkIn(html: string, base: string): string | null {
  for (const tag of tagsIn(html, 'link')) {
    if (!/\brel=["']?alternate/i.test(tag) || !/application\/(?:rss|atom)\+xml/i.test(tag) || /comments/i.test(tag)) continue;
    const href = tag.match(/\bhref=["']([^"']+)["']/i)?.[1].replace(/&amp;/g, '&');
    if (href && URL.canParse(href, base)) return new URL(href, base).href;
  }
  return null;
}

const plainName = (name: string) =>
  companyCoreName(name)
    .toLowerCase()
    .replace(/^the /, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
/** Shorter names are mostly ordinary words. */
const SHORTEST_NAME = 5;

/** Names that belong to one company only. Two tickers of the same company count as one. */
function namesOf(universe: Map<string, SecIssuer>): Map<string, SecIssuer | null> {
  const names = new Map<string, SecIssuer | null>();
  for (const issuer of universe.values()) {
    const name = plainName(issuer.name);
    if (name.length < SHORTEST_NAME) continue;
    const known = names.get(name);
    if (known === undefined) names.set(name, issuer);
    else if (known && known.cik !== issuer.cik) names.set(name, null);
  }
  return names;
}

/** "Green Dot: Creating a standalone bank" and "Quick Value #343 - LKQ". The name has to be a whole part of the headline, never a word in it. */
function issuerInHeadline(
  title: string,
  universe: Map<string, SecIssuer>,
  names: Map<string, SecIssuer | null>
): SecIssuer | null {
  const parts = title.split(/\s+[-–—|]\s+|:\s+/);
  if (parts.length < 2) return null;
  const last = parts.at(-1)!.trim();
  const byTicker = /^[A-Z]{3,5}$/.test(last) && !AMBIGUOUS_TICKER_STOPWORDS.has(last) ? universe.get(last) : undefined;
  return names.get(plainName(parts[0])) ?? byTicker ?? null;
}

/** The first post on a stock and side is the call. Everything else is counted, so a reader sees what was left out. */
export function findCalls(
  posts: NewsletterPost[],
  universe: Map<string, SecIssuer>,
  feed?: Pick<FeedSource, 'defaultStance' | 'authorId'>
): { calls: Omit<NewsletterCall, 'result'>[]; skipped: Skipped } {
  const names = namesOf(universe);
  const calls = new Map<string, Omit<NewsletterCall, 'result'>>();
  const skipped: Skipped = {};
  const skip = (why: SkipReason) => (skipped[why] = (skipped[why] ?? 0) + 1);
  for (const post of [...posts].sort((a, b) => a.at.localeCompare(b.at))) {
    const excerpt = post.summary.slice(0, 210);
    const found = extractIssuerFromPost(post.title, post.summary, universe);
    const issuer = found?.confidence === 'high' ? found.issuer : issuerInHeadline(post.title, universe, names);
    if (!issuer) {
      skip('no_stock');
      continue;
    }
    const { ticker, name } = issuer;
    const read = classifyPost({
      title: post.title,
      excerpt,
      ticker,
      companyName: name,
      feedStance: feed?.defaultStance ?? 'long',
      requiresExplicitCue: feed ? COMMENTARY_FIRST_AUTHOR_IDS.has(feed.authorId) : false,
    });
    if (read.kind !== 'call') {
      skip(WHY[read.reason!]);
      continue;
    }
    const key = `${ticker}:${read.direction}`;
    if (calls.has(key)) skip('repeat');
    else
      calls.set(key, {
        ticker,
        name,
        side: read.direction!,
        basis: read.basis!,
        at: post.at,
        title: post.title,
        url: post.url,
        paid: post.paid,
      });
  }
  return { calls: [...calls.values()].reverse(), skipped };
}

export function scoreCalls(
  calls: Omit<NewsletterCall, 'result'>[],
  bars: Record<string, DailyBar[]>,
  benchmarkOf: (ticker: string) => string
): NewsletterCall[] {
  return calls.map((c) => {
    const benchmark = benchmarkOf(c.ticker);
    const perf = measureCall(c.at, c.side, bars[c.ticker] ?? [], bars[benchmark] ?? []);
    const { entryDate, returnPct, benchmarkPct, alphaPct } = perf ?? {};
    return {
      ...c,
      result:
        perf && perf.sessionsOpen >= MIN_SESSIONS_TO_SCORE
          ? { entryDate: entryDate!, returnPct: returnPct!, benchmarkPct: benchmarkPct!, alphaPct: alphaPct!, benchmark }
          : null,
    };
  });
}

/** Below this a record says more about luck than about the author. */
export const ENOUGH_CALLS = 15;

export interface NewsletterRecord {
  scored: number;
  ahead: number;
  medianPct: number | null;
}

export function recordOf(calls: NewsletterCall[]): NewsletterRecord {
  const alphas = calls.flatMap((c) => (c.result ? [c.result.alphaPct] : []));
  const middle = median(alphas);
  return {
    scored: alphas.length,
    ahead: alphas.filter((a) => a > 0).length,
    medianPct: middle === null ? null : Math.round(middle * 10) / 10,
  };
}
