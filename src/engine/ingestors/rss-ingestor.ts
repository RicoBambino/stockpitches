import type { Author, Company, Pitch, PitchStatus } from '@/lib/types';
import { COMPANY_PROFILES } from '@/data/company-profiles';
import {
  classifyPost,
  COMMENTARY_FIRST_AUTHOR_IDS,
  type PostClassification,
} from '@/engine/call-classifier';
import { PUBLIC_RESEARCH_FEEDS, type FeedSource } from '@/engine/sources';
import { matchCompanySafely } from '@/engine/ticker-resolver';
import { slugify } from '@/lib/format';
import { stripHtml } from '@/lib/html';
import {
  extractIssuerFromPost,
  loadSecTickerUniverse,
  type SecIssuer,
} from '@/engine/sec-universe';

export interface FeedHarvestTelemetry {
  feedId: string;
  authorFirm: string;
  rssUrl: string;
  paywallTier: FeedSource['paywallTier'];
  httpStatus: number | 'error';
  postsScanned: number;
  pitchesMatched: number;
  paywalledPostsFlagged: number;
  error?: string;
}

export interface RssIngestionResult {
  sourcesScanned: number;
  pitchesDiscovered: number;
  newPitches: Pitch[];
  newCompanies: Company[];
  newAuthors: Author[];
  telemetry: FeedHarvestTelemetry[];
  logs: string[];
}

function extractTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(regex);
  return match ? stripHtml(match[1]) : '';
}

function extractRawTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(regex);
  return match ? match[1] : '';
}

function extractLink(block: string): string {
  const textLink = extractTag(block, 'link');
  if (textLink.startsWith('http')) return textLink;
  const hrefMatch = block.match(/<link[^>]+href=["'](https?:\/\/[^"']+)["']/i);
  return hrefMatch ? hrefMatch[1] : '';
}

function detectPostPaywall(rawItemXml: string, feed: FeedSource, cleanSummary: string): boolean {
  if (feed.paywallTier === 'paywalled') return true;
  const hay = `${rawItemXml} ${cleanSummary}`.toLowerCase();
  return (
    hay.includes('only_paid') ||
    hay.includes('for paid subscribers') ||
    hay.includes('upgrade to paid') ||
    hay.includes('this post is for paying') ||
    hay.includes('keep reading with a') ||
    hay.includes('subscribe to continue reading')
  );
}

/** Same reading as the site makes at load time, so a post keeps its classification. */
function classifyFeedPost(
  feed: FeedSource,
  company: Company,
  title: string,
  excerpt: string
): PostClassification {
  const post = {
    title,
    excerpt,
    ticker: company.ticker,
    feedStance: feed.defaultStance,
    requiresExplicitCue: COMMENTARY_FIRST_AUTHOR_IDS.has(feed.authorId),
  };
  const result = classifyPost({ ...post, companyName: company.name });
  const curatedName = COMPANY_PROFILES.get(company.ticker)?.name;
  return result.reason === 'subject_unverified' && curatedName
    ? classifyPost({ ...post, companyName: curatedName })
    : result;
}

/**
 * The auto-publish rule. A post goes live without a person looking at it only when the headline or
 * an explicit ticker identifies the company, the classifier finds that company in the text as well,
 * and the feed gives a usable date. Everything else waits for review.
 */
export function reviewStatus(post: {
  matchConfidence: 'high' | 'medium';
  classification: PostClassification;
  isDated: boolean;
}): PitchStatus {
  const isAboutCompany =
    post.matchConfidence === 'high' && post.classification.reason !== 'subject_unverified';
  return isAboutCompany && post.isDated ? 'published' : 'pending_review';
}

/** Placeholder until the SIC code has been read from the issuer's SEC submissions. */
export const UNCLASSIFIED_SECTOR = 'Equities';

function buildCompanyFromSecIssuer(issuer: SecIssuer, feed: FeedSource): Company {
  const ticker = issuer.ticker;
  const slug = ticker.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const themes: string[] = [];
  if (feed.defaultStyle.toLowerCase().includes('special')) themes.push('special-situations');
  if (feed.defaultStyle.toLowerCase().includes('compound')) themes.push('compounders');
  if (feed.defaultStyle.toLowerCase().includes('value')) themes.push('deep-value');
  if (feed.defaultStyle.toLowerCase().includes('small')) themes.push('microcaps');

  return {
    id: `co-${slug}`,
    ticker,
    slug,
    name: issuer.name,
    exchange: 'US Listed',
    country: 'United States',
    countrySlug: 'united-states',
    countryCode: 'US',
    sector: UNCLASSIFIED_SECTOR,
    sectorSlug: slugify(UNCLASSIFIED_SECTOR),
    industry: 'Not classified',
    cik: issuer.cik,
    currency: 'USD',
    benchmarkTicker: 'IWM',
    currentPrice: 0,
    priceChange1dPct: 0,
    marketCapUsdM: 0,
    peRatio: null,
    evEbitda: null,
    fcfYieldPct: null,
    revenueGrowthYoyPct: null,
    operatingMarginPct: null,
    roicPct: null,
    netDebtEbitda: null,
    dilutedShares: null,
    ttmRevenueUsdM: null,
    ttmEbitdaUsdM: null,
    ttmFcfUsdM: null,
    upsideTargetPct: null,
    description: `${issuer.name} (${ticker}) files with the US Securities and Exchange Commission under CIK ${issuer.cik}.`,
    convictionScore: 0,
    consensusScore: 0,
    authorAlphaScore: 0,
    qualityScore: 0,
    valuationScore: 0,
    verdict: 'Watchlist',
    themes,
    aiSummary: '',
    aiBullCase: [],
    aiBearCase: [],
    aiCatalysts: [],
    aiRisks: [],
    secHighlights: [],
    insiderTrades: [],
    sparkline: [],
    pitchCount: 0,
    longCount: 0,
    shortCount: 0,
    avgAlphaPct: 0,
    latestPitchAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function buildAuthorFromFeed(feed: FeedSource): Author {
  const styles = [slugify(feed.defaultStyle)];
  return {
    id: feed.authorId,
    slug: feed.authorSlug,
    name: feed.authorName,
    firm: feed.authorFirm,
    authorType: feed.authorType,
    websiteUrl: feed.websiteUrl,
    rssUrl: feed.rssUrl,
    twitterHandle: feed.twitterHandle,
    bio: feed.bio,
    focusStyles: styles,
    pitchCount: 0,
    hitRatePct: 0,
    avgReturnPct: 0,
    avgAlphaPct: 0,
    bestCallTicker: '—',
    bestCallReturnPct: 0,
    verified: true,
  };
}

/** Every post needs price history back to its date, so old archive posts would bloat the snapshot. */
const MAX_POST_AGE_MS = 3 * 365 * 86_400_000;

async function fetchSingleFeed(
  feed: FeedSource,
  existingCompanies: Company[],
  existingAuthorIds: Set<string>,
  existingUrls: Set<string>,
  secUniverse: Map<string, SecIssuer>,
  discoveredCompanyByTicker: Map<string, Company>,
  discoveredAuthorsById: Map<string, Author>,
  maxNewPerFeed = 5
): Promise<{
  pitches: Pitch[];
  telemetry: FeedHarvestTelemetry;
  log: string;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const telemetry: FeedHarvestTelemetry = {
    feedId: feed.id,
    authorFirm: feed.authorFirm,
    rssUrl: feed.rssUrl,
    paywallTier: feed.paywallTier,
    httpStatus: 'error',
    postsScanned: 0,
    pitchesMatched: 0,
    paywalledPostsFlagged: 0,
  };

  try {
    const res = await fetch(feed.rssUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'StockPitches.com Research Harvester/2.2 (+https://stockpitches.com)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
      },
      cache: 'no-store',
    });

    telemetry.httpStatus = res.status;
    if (!res.ok) {
      telemetry.error = `HTTP ${res.status}`;
      return {
        pitches: [],
        telemetry,
        log: `RSS [${feed.authorFirm}]: HTTP ${res.status} (${feed.paywallTier})`,
      };
    }

    const xml = await res.text();
    const itemBlocks = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];
    telemetry.postsScanned = itemBlocks.length;
    const matched: Pitch[] = [];

    for (const block of itemBlocks.slice(0, 20)) {
      if (matched.length >= maxNewPerFeed) break;

      const title = extractTag(block, 'title');
      const link = extractLink(block);
      const rawDesc =
        extractRawTag(block, 'description') ||
        extractRawTag(block, 'summary') ||
        extractRawTag(block, 'content:encoded');
      const description = stripHtml(rawDesc);
      const pubDateRaw =
        extractTag(block, 'pubDate') ||
        extractTag(block, 'published') ||
        extractTag(block, 'updated');

      if (!title || !link || !link.startsWith('http') || existingUrls.has(link)) continue;

      const now = Date.now();
      const publishedMs = Date.parse(pubDateRaw);
      if (publishedMs < now - MAX_POST_AGE_MS) continue;
      const isDated = publishedMs <= now;
      const publishedAt = new Date(isDated ? publishedMs : now).toISOString();

      const isPostPaywalled = detectPostPaywall(block, feed, description);
      if (isPostPaywalled) telemetry.paywalledPostsFlagged += 1;

      // Tracked companies first, then the official 10,000+ SEC EDGAR US issuer universe
      const tracked = matchCompanySafely(title, description, existingCompanies);
      const sec =
        tracked?.confidence === 'high' ? null : extractIssuerFromPost(title, description, secUniverse);
      const match =
        sec && (!tracked || sec.confidence === 'high')
          ? {
              company:
                existingCompanies.find((c) => c.ticker === sec.issuer.ticker) ??
                discoveredCompanyByTicker.get(sec.issuer.ticker) ??
                buildCompanyFromSecIssuer(sec.issuer, feed),
              confidence: sec.confidence,
            }
          : tracked;
      if (!match) continue;
      const { company, confidence: matchConfidence } = match;

      const supportingQuote = description.slice(0, 210).trim();
      const classification = classifyFeedPost(feed, company, title, supportingQuote);
      if (!existingCompanies.includes(company)) {
        if (classification.direction === 'short' && !company.themes.includes('short-ideas')) {
          company.themes.unshift('short-ideas');
        }
        discoveredCompanyByTicker.set(company.ticker, company);
      }

      // Ensure author record exists for 1:1 attribution
      if (!existingAuthorIds.has(feed.authorId) && !discoveredAuthorsById.has(feed.authorId)) {
        discoveredAuthorsById.set(feed.authorId, buildAuthorFromFeed(feed));
      }

      const pitchSlug = `${company.slug}-${feed.authorSlug}-${publishedAt.slice(0, 7)}-${Math.abs(
        hashString(link)
      )
        .toString(36)
        .slice(0, 5)}`;

      existingUrls.add(link);

      matched.push({
        id: `p-rss-${Math.abs(hashString(link)).toString(36)}`,
        slug: pitchSlug,
        status: reviewStatus({ matchConfidence, classification, isDated }),
        companyId: company.id,
        companyTicker: company.ticker,
        companyName: company.name,
        authorId: feed.authorId,
        authorSlug: feed.authorSlug,
        authorName: feed.authorName,
        authorFirm: feed.authorFirm,
        title,
        canonicalUrl: link,
        sourceName: feed.authorFirm,
        sourceType: feed.sourceType,
        stance: classification.direction ?? 'watch',
        investmentStyle: feed.defaultStyle,
        publishedAt,
        supportingQuote,
        entryTradeDate: null,
        priceAtPitch: 0,
        targetPrice: null,
        benchmarkTicker: company.benchmarkTicker,
        sp500AtPitch: 0,
        returnSincePitchPct: 0,
        sp500ReturnPct: 0,
        alphaPct: 0,
        thesisHealth: 'pending_filings',
        summary: description.slice(0, 320).trim(),
        bullPoints: [],
        bearPoints: [],
        catalysts: [],
        isPaywalledSource: isPostPaywalled,
        isAiGenerated: false,
        qualityRating: 0,
      });
    }

    telemetry.pitchesMatched = matched.length;
    return {
      pitches: matched,
      telemetry,
      log: `RSS [${feed.authorFirm} · ${feed.paywallTier}]: scanned ${itemBlocks.length} posts, harvested ${matched.length} ticker-matched pitches (${telemetry.paywalledPostsFlagged} paywalled flagged)`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'fetch error';
    telemetry.error = msg;
    return {
      pitches: [],
      telemetry,
      log: `RSS [${feed.authorFirm}]: skipped (${msg})`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

export async function ingestPublicRssFeeds(
  companies: Company[],
  existingUrls: Set<string>,
  existingAuthors: Author[] = [],
  options: { maxNewPerFeed?: number; maxNewCompaniesTotal?: number } = {}
): Promise<RssIngestionResult> {
  const secUniverse = await loadSecTickerUniverse();
  const existingAuthorIds = new Set(existingAuthors.map((a) => a.id));
  const discoveredCompanyByTicker = new Map<string, Company>();
  const discoveredAuthorsById = new Map<string, Author>();

  const maxNewPerFeed = options.maxNewPerFeed ?? 4;
  const maxNewCompaniesTotal = options.maxNewCompaniesTotal ?? 35;

  const results = await Promise.all(
    PUBLIC_RESEARCH_FEEDS.map((feed) =>
      fetchSingleFeed(
        feed,
        companies,
        existingAuthorIds,
        existingUrls,
        secUniverse,
        discoveredCompanyByTicker,
        discoveredAuthorsById,
        maxNewPerFeed
      )
    )
  );

  // Cap total newly added companies per run so engine runtime stays fast & polite to SEC EDGAR
  const allowedNewCompanies = Array.from(discoveredCompanyByTicker.values()).slice(
    0,
    maxNewCompaniesTotal
  );
  const allowedCompanyIds = new Set([
    ...companies.map((c) => c.id),
    ...allowedNewCompanies.map((c) => c.id),
  ]);

  const newPitches = results
    .flatMap((r) => r.pitches)
    .filter((p) => allowedCompanyIds.has(p.companyId));

  const usedAuthorIds = new Set(newPitches.map((p) => p.authorId));
  const newAuthors = Array.from(discoveredAuthorsById.values()).filter((a) =>
    usedAuthorIds.has(a.id)
  );

  const telemetry = results.map((r) => r.telemetry);
  const logs = [
    `SEC EDGAR Universe: loaded ${secUniverse.size.toLocaleString()} US public issuers ($0 public-domain)`,
    ...results.map((r) => r.log),
  ];

  return {
    sourcesScanned: PUBLIC_RESEARCH_FEEDS.length,
    pitchesDiscovered: newPitches.length,
    newPitches,
    newCompanies: allowedNewCompanies,
    newAuthors,
    telemetry,
    logs,
  };
}
