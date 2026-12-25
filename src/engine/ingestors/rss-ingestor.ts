import type { Author, Company, Pitch, Stance } from '@/lib/types';
import { PUBLIC_RESEARCH_FEEDS, type FeedSource } from '@/engine/sources';
import { matchCompanySafely } from '@/engine/ticker-resolver';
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

function stripHtml(html: string): string {
  return html
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&#8217;|&#8216;/g, "'")
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#8211;|&#8212;/g, '—')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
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

function detectStance(title: string, summary: string, defaultStance: Stance): Stance {
  if (defaultStance === 'short') return 'short';
  const t = title.toLowerCase();
  if (
    t.includes('short thesis') ||
    t.includes('short case') ||
    t.includes('short idea') ||
    t.startsWith('short ') ||
    t.includes('(short)') ||
    t.includes('problems at ') ||
    t.includes('bear case')
  ) {
    return 'short';
  }
  return defaultStance;
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function buildCompanyFromSecIssuer(issuer: SecIssuer, feed: FeedSource, stance: Stance): Company {
  const ticker = issuer.ticker;
  const slug = ticker.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const themes: string[] = [];
  if (stance === 'short') themes.push('short-ideas');
  if (feed.defaultStyle.toLowerCase().includes('special')) themes.push('special-situations');
  if (feed.defaultStyle.toLowerCase().includes('compound')) themes.push('compounders');
  if (feed.defaultStyle.toLowerCase().includes('value')) themes.push('deep-value');
  if (feed.defaultStyle.toLowerCase().includes('small')) themes.push('microcaps');
  if (!themes.length) themes.push('deep-value');

  return {
    id: `co-${slug}`,
    ticker,
    slug,
    name: issuer.name,
    exchange: 'US Listed',
    country: 'United States',
    countrySlug: 'united-states',
    countryCode: 'US',
    sector: 'Equities',
    sectorSlug: 'equities',
    industry: 'Public Equity (SEC EDGAR Verified)',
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
    description: `${issuer.name} (${ticker}) — public US issuer tracked via SEC EDGAR (CIK ${issuer.cik}) and verified independent equity research pitches.`,
    convictionScore: 55,
    consensusScore: 60,
    authorAlphaScore: 55,
    qualityScore: 50,
    valuationScore: 50,
    verdict: stance === 'short' ? 'Short Signal' : 'Watchlist',
    themes,
    aiSummary: `Harvested from verified public equity research covering ${issuer.name} (${ticker}); financials and Form 4 insider filings refreshed automatically via SEC EDGAR.`,
    aiBullCase: [`Covered in verified public equity research by ${feed.authorFirm}.`],
    aiBearCase: ['Review full primary research write-up and latest SEC 10-K/10-Q risk factors before acting.'],
    aiCatalysts: ['Upcoming quarterly SEC 10-Q / 10-K filings and Form 4 insider activity.'],
    aiRisks: ['Execution, balance-sheet leverage, and valuation re-rating risk.'],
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

      const isPostPaywalled = detectPostPaywall(block, feed, description);
      if (isPostPaywalled) telemetry.paywalledPostsFlagged += 1;

      const stance = detectStance(title, description, feed.defaultStance);

      // 1. Try matching existing tracked companies first (stopword-safe)
      let company: Company | null = matchCompanySafely(title, description, existingCompanies);
      let matchConfidence: 'high' | 'medium' = 'high';

      // 2. Otherwise resolve against official 10,000+ SEC EDGAR US issuer universe
      if (!company) {
        const secMatch = extractIssuerFromPost(title, description, secUniverse);
        if (!secMatch) continue;
        matchConfidence = secMatch.confidence;
        const sym = secMatch.issuer.ticker;
        company =
          existingCompanies.find((c) => c.ticker === sym) ??
          discoveredCompanyByTicker.get(sym) ??
          null;
        if (!company) {
          company = buildCompanyFromSecIssuer(secMatch.issuer, feed, stance);
          discoveredCompanyByTicker.set(sym, company);
        }
      }

      // Ensure author record exists for 1:1 attribution
      if (!existingAuthorIds.has(feed.authorId) && !discoveredAuthorsById.has(feed.authorId)) {
        discoveredAuthorsById.set(feed.authorId, buildAuthorFromFeed(feed));
      }

      const publishedAt =
        pubDateRaw && !Number.isNaN(Date.parse(pubDateRaw))
          ? new Date(pubDateRaw).toISOString()
          : new Date().toISOString();

      const excerptQuote =
        description.length > 25
          ? description.slice(0, 210).trim()
          : `${title} — published by ${feed.authorFirm}.`;

      const pitchSlug = `${company.slug}-${feed.authorSlug}-${publishedAt.slice(0, 7)}-${Math.abs(
        hashString(link)
      )
        .toString(36)
        .slice(0, 5)}`;

      existingUrls.add(link);

      matched.push({
        id: `p-rss-${Math.abs(hashString(link)).toString(36)}`,
        slug: pitchSlug,
        // High-confidence explicit ticker matches from verified feeds publish into PoC; medium-confidence queue for review
        status: matchConfidence === 'high' ? 'published' : 'pending_review',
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
        stance,
        investmentStyle: feed.defaultStyle,
        publishedAt,
        supportingQuote: excerptQuote,
        entryTradeDate: null,
        priceAtPitch: company.currentPrice,
        targetPrice: null,
        benchmarkTicker: company.benchmarkTicker,
        sp500AtPitch: 0,
        returnSincePitchPct: 0,
        sp500ReturnPct: 0,
        alphaPct: 0,
        thesisHealth: 'pending_filings',
        summary: isPostPaywalled
          ? `Paywalled source excerpt (${feed.authorFirm}): ${excerptQuote}`
          : description.slice(0, 320) || `${title} — independent equity research by ${feed.authorFirm}.`,
        bullPoints:
          stance === 'long'
            ? [`Primary thesis from ${feed.authorFirm}: ${title}`]
            : ['See original publication for counter-thesis considerations.'],
        bearPoints:
          stance === 'short'
            ? [`Short thesis from ${feed.authorFirm}: ${title}`]
            : ['Review full SEC 10-K/10-Q filings for balance-sheet and execution risks.'],
        catalysts: ['Tracked automatically via SEC EDGAR XBRL & Form 4 filings.'],
        isPaywalledSource: isPostPaywalled,
        isAiGenerated: false,
        qualityRating: isPostPaywalled ? 8.1 : 8.3,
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
