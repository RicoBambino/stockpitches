import type { Company, Pitch, Stance } from '@/lib/types';
import { PUBLIC_RESEARCH_FEEDS, type FeedSource } from '@/engine/sources';
import { matchCompanySafely } from '@/engine/ticker-resolver';
import { slugify } from '@/lib/format';

interface RawFeedItem {
  title: string;
  link: string;
  pubDate: string;
  description: string;
}

function stripHtml(html: string): string {
  return html
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(regex);
  return match ? stripHtml(match[1]) : '';
}

function parseRssXml(xml: string): RawFeedItem[] {
  const items: RawFeedItem[] = [];
  const itemMatches =
    xml.match(/<item[\s\S]*?<\/item>/gi) ??
    xml.match(/<entry[\s\S]*?<\/entry>/gi) ??
    [];

  for (const block of itemMatches.slice(0, 15)) {
    const title = extractTag(block, 'title');
    let link = extractTag(block, 'link');
    if (!link) {
      const hrefMatch = block.match(/<link[^>]*href=["']([^"']+)["']/i);
      link = hrefMatch ? hrefMatch[1] : '';
    }
    const pubDate =
      extractTag(block, 'pubDate') ||
      extractTag(block, 'published') ||
      extractTag(block, 'updated') ||
      new Date().toISOString();
    const description =
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      extractTag(block, 'content:encoded') ||
      '';

    if (title && link) {
      items.push({ title, link, pubDate, description });
    }
  }
  return items;
}

function detectStance(text: string, isShortPublisher: boolean): Stance {
  const lower = text.toLowerCase();
  if (
    isShortPublisher ||
    /\b(short thesis|short pitch|problems at|bear case|red flag|forensic short|fraud)\b/.test(
      lower
    )
  ) {
    return 'short';
  }
  if (/\b(watchlist|monitoring|passing on)\b/.test(lower)) {
    return 'watch';
  }
  return 'long';
}

async function fetchFeed(feed: FeedSource): Promise<RawFeedItem[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(feed.rssUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'StockPitches.com Research Bot/2.0 (+https://stockpitches.com/methodology)',
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssXml(xml);
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export async function ingestPublicRssFeeds(
  companies: Company[],
  existingUrls: Set<string>
): Promise<{
  sourcesScanned: number;
  pitchesDiscovered: number;
  newPitches: Pitch[];
  logs: string[];
}> {
  const newPitches: Pitch[] = [];
  const logs: string[] = [];
  let pitchesDiscovered = 0;

  await Promise.all(
    PUBLIC_RESEARCH_FEEDS.map(async (feed) => {
      const items = await fetchFeed(feed);
      if (items.length === 0) {
        logs.push(`RSS [${feed.authorFirm}]: 0 items fetched (skipped gracefully)`);
        return;
      }

      let matched = 0;
      for (const item of items) {
        const company = matchCompanySafely(item.title, item.description, companies);
        if (!company) continue;
        pitchesDiscovered += 1;
        if (existingUrls.has(item.link)) continue;
        existingUrls.add(item.link);
        matched += 1;

        const stance = detectStance(
          `${item.title} ${item.description}`,
          feed.authorSlug === 'the-bear-cave'
        );
        const publishedIso = Number.isNaN(Date.parse(item.pubDate))
          ? new Date().toISOString()
          : new Date(item.pubDate).toISOString();

        const quote = item.description.slice(0, 240).trim();
        const id = `p-rss-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        newPitches.push({
          id,
          slug: slugify(`${company.ticker}-${feed.authorSlug}-${publishedIso.slice(0, 10)}-${id.slice(-4)}`),
          status: 'pending_review', // Human-in-the-loop review required before publishing!
          companyId: company.id,
          companyTicker: company.ticker,
          companyName: company.name,
          authorId: feed.authorId,
          authorSlug: feed.authorSlug,
          authorName: feed.authorName,
          authorFirm: feed.authorFirm,
          title: item.title,
          canonicalUrl: item.link,
          sourceName: feed.authorFirm,
          sourceType: feed.sourceType,
          stance,
          investmentStyle: feed.defaultStyle,
          publishedAt: publishedIso,
          supportingQuote: quote,
          entryTradeDate: null,
          priceAtPitch: 0,
          targetPrice: null,
          benchmarkTicker: company.benchmarkTicker,
          sp500AtPitch: 0,
          returnSincePitchPct: 0,
          sp500ReturnPct: 0,
          alphaPct: 0,
          thesisHealth: 'pending_filings',
          summary: quote || `Pending human review: ${item.title}`,
          bullPoints: [],
          bearPoints: [],
          catalysts: [],
          isPaywalledSource: feed.isPaywalled,
          isAiGenerated: false,
          qualityRating: 8.0,
        });
      }

      logs.push(
        `RSS [${feed.authorFirm}]: scanned ${items.length} posts, queued ${matched} pending_review pitches`
      );
    })
  );

  return {
    sourcesScanned: PUBLIC_RESEARCH_FEEDS.length,
    pitchesDiscovered,
    newPitches,
    logs,
  };
}
