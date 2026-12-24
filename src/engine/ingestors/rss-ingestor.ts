import type { Company, Pitch, Stance } from '@/lib/types';
import { PUBLIC_RESEARCH_FEEDS, type FeedSource } from '@/engine/sources';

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
  const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s\S]*?<\/entry>/gi) ?? [];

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

function detectStance(text: string, defaultIsShort: boolean): Stance {
  const lower = text.toLowerCase();
  if (
    defaultIsShort ||
    /\b(short thesis|short pitch|bear case|overvalued|red flag|forensic short|fraud)\b/.test(lower)
  ) {
    return 'short';
  }
  if (/\b(watchlist|monitoring|neutral|passing on)\b/.test(lower)) {
    return 'watch';
  }
  return 'long';
}

function matchCompany(item: RawFeedItem, companies: Company[]): Company | null {
  const haystack = `${item.title} ${item.description.slice(0, 500)}`;
  for (const company of companies) {
    const tickerEsc = company.ticker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const tickerPattern = new RegExp(`(\\$${tickerEsc}|\\(${tickerEsc}\\)|\\b${tickerEsc}\\b)`);
    const shortName = company.name.split(',')[0].replace(/\s+(plc|Inc\.|Corp\.|Ltd\.|N\.V\.|S\.A\.|AB|Group)$/i, '').trim();
    const namePattern = new RegExp(`\\b${shortName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');

    if (tickerPattern.test(haystack) || (shortName.length >= 4 && namePattern.test(haystack))) {
      return company;
    }
  }
  return null;
}

async function fetchFeed(feed: FeedSource): Promise<RawFeedItem[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(feed.rssUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'StockPitches.com Autonomous Research Bot/1.0 (+https://stockpitches.com/engine)',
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
        logs.push(`RSS [${feed.name}]: unreachable or 0 new items (skipped gracefully)`);
        return;
      }
      let matched = 0;
      for (const item of items) {
        const company = matchCompany(item, companies);
        if (!company) continue;
        pitchesDiscovered += 1;
        if (existingUrls.has(item.link)) continue;
        existingUrls.add(item.link);
        matched += 1;

        const stance = detectStance(
          `${item.title} ${item.description}`,
          feed.authorSlug === 'forensic-short-desk'
        );
        const publishedIso = Number.isNaN(Date.parse(item.pubDate))
          ? new Date().toISOString()
          : new Date(item.pubDate).toISOString();

        const summary =
          item.description.length > 40
            ? `${item.description.slice(0, 260).trim()}${item.description.length > 260 ? '…' : ''}`
            : `Newly ingested ${stance} research pitch on ${company.name} (${company.ticker}) from ${feed.name}.`;

        newPitches.push({
          id: `p-rss-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          companyId: company.id,
          companyTicker: company.ticker,
          companyName: company.name,
          authorId: `auth-${feed.authorSlug}`,
          authorSlug: feed.authorSlug,
          authorName: feed.authorName,
          authorFirm: feed.authorFirm,
          title: item.title,
          canonicalUrl: item.link,
          sourceName: feed.name,
          sourceType: feed.sourceType,
          stance,
          investmentStyle: feed.defaultStyle,
          publishedAt: publishedIso,
          priceAtPitch: company.currentPrice,
          targetPrice: company.upsideTargetPct
            ? Number((company.currentPrice * (1 + company.upsideTargetPct / 100)).toFixed(2))
            : null,
          sp500AtPitch: 6015,
          returnSincePitchPct: 0,
          sp500ReturnPct: 0,
          alphaPct: 0,
          summary,
          bullPoints: company.aiBullCase.slice(0, 2),
          bearPoints: company.aiBearCase.slice(0, 1),
          catalysts: company.aiCatalysts.slice(0, 1),
          isPaywalledSource: feed.isPaywalled,
          isAiGenerated: false,
          qualityRating: 8.4,
        });
      }
      logs.push(`RSS [${feed.name}]: scanned ${items.length} posts, matched ${matched} new pitches`);
    })
  );

  return {
    sourcesScanned: PUBLIC_RESEARCH_FEEDS.length,
    pitchesDiscovered,
    newPitches,
    logs,
  };
}
