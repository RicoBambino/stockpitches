import { buildAuthorFromFeed } from '@/engine/ingestors/rss-ingestor';
import type { OlderCall } from '@/engine/older';
import { PUBLIC_RESEARCH_FEEDS } from '@/engine/sources';
import { getDeeper } from '@/lib/deeper';
import { getOlder } from '@/lib/older';
import fs from 'node:fs';
import path from 'node:path';
import {
  VERIFIED_AUTHORS,
  VERIFIED_COMPANIES,
  VERIFIED_PITCHES,
  VERIFIED_THESIS_CLAIMS,
} from '@/data/verified-seed';
import { enrichStore, FILING_DAYS, type EnrichedStore } from '@/engine/enrich';
import { buildPreview, previewEvent, type Preview } from '@/engine/before-results';
import { coverWords, dividendChange, readDividend } from '@/engine/dividend';
import type { FeedEvent } from '@/engine/events';
import { buildCalendar, estimateNextReport, type CalendarItem } from '@/engine/calendar';
import type { CoverageCard, JournalStock, StockOption } from '@/lib/portfolio';
import type { FinancialHistory } from '@/engine/financial-history';
import type { Reported } from '@/engine/reported';
import type { ValuationBase } from '@/lib/valuation';
import { callPath, type CallPath } from '@/engine/aging';
import { dropRepeats, noticeGap, type FilingNote } from '@/engine/filing-notes';
import { isFinancialCompany } from '@/engine/plausibility';
import { announcedOn, reaction, reportsSince, type ResultsEntry } from '@/engine/results-report';
import { reviewYear, yearsWithCalls, type YearReview } from '@/engine/year-review';
import { valuationBase } from '@/engine/valuation-base';
import { summarizeInsiders } from '@/engine/signal-score';
import type {
  Author,
  Call,
  Company,
  DailyBar,
  EngineRun,
  EngineStore,
  Pitch,
  ScreenerFilters,
  ThesisClaim,
  TrackRecord,
} from '@/lib/types';
import { recomputeAllMetrics } from '@/engine/scorer';
import { buildAlignedBenchmarkSeries } from '@/engine/returns';

/**
 * `ENGINE_STORE_PATH` lets a trial run of the engine work on a copy of the snapshot. Because the path
 * can change, next.config.ts names the file to deploy, and the reads below are hidden from the bundler.
 */
export const STORE_PATH =
  process.env.ENGINE_STORE_PATH || path.join(process.cwd(), 'data', 'engine-store.json');

/**
 * The first reading of the filings, for a snapshot written before the engine kept them. A snapshot that
 * has its own always wins, so this file stops mattering after the engine's next run. It sits next to
 * the snapshot, so a trial run on a copy never picks up figures that are not its own.
 */
const FIRST_READING_PATH = path.join(path.dirname(STORE_PATH), 'reported.json');

const FIRST_FILINGS_PATH = path.join(path.dirname(STORE_PATH), 'filings.json');

function readJson<T>(file: string): T | undefined {
  if (!fs.existsSync(/* turbopackIgnore: true */ file)) return undefined;
  return JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ file, 'utf-8')) as T;
}

let memoryStore: EngineStore | null = null;

function buildDefaultStore(): EngineStore {
  const computed = recomputeAllMetrics(
    VERIFIED_COMPANIES,
    VERIFIED_AUTHORS,
    VERIFIED_PITCHES,
    VERIFIED_THESIS_CLAIMS
  );
  return {
    companies: computed.companies,
    authors: computed.authors,
    pitches: computed.pitches,
    claims: VERIFIED_THESIS_CLAIMS.map((c) => ({ ...c, origin: 'thesis' as const })),
    dailyPrices: {},
    engineRuns: [],
    lastUpdatedAt: '2026-12-24T00:00:00Z',
  };
}

/**
 * The verified seed is only for a checkout without a snapshot. A snapshot that exists but cannot be
 * read is an error: falling back to the seed would let the next engine run overwrite real data.
 */
export function loadEngineStore(): EngineStore {
  if (memoryStore) return memoryStore;
  if (!fs.existsSync(/* turbopackIgnore: true */ STORE_PATH)) {
    memoryStore = buildDefaultStore();
    return memoryStore;
  }
  const parsed = JSON.parse(fs.readFileSync(/* turbopackIgnore: true */ STORE_PATH, 'utf-8')) as EngineStore;
  if (!parsed?.companies?.length || !parsed.pitches?.length) {
    throw new Error(`Engine snapshot ${STORE_PATH} has no companies or pitches`);
  }
  memoryStore = {
    ...parsed,
    claims: parsed.claims ?? VERIFIED_THESIS_CLAIMS,
    dailyPrices: parsed.dailyPrices ?? {},
    reported: parsed.reported ?? readJson<Reported>(FIRST_READING_PATH),
    filings: parsed.filings ?? readJson<NonNullable<EngineStore['filings']>>(FIRST_FILINGS_PATH),
  };
  return memoryStore;
}

/** Writes to a temporary file first, so an interrupted run cannot leave half a snapshot behind. */
export function saveEngineStore(store: EngineStore): void {
  const temporary = `${STORE_PATH}.tmp`;
  try {
    fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
    fs.writeFileSync(temporary, JSON.stringify(store, null, 2), 'utf-8');
    fs.renameSync(temporary, STORE_PATH);
  } catch (err) {
    fs.rmSync(temporary, { force: true });
    // Serverless hosts have a read-only disk; the new snapshot then lives in memory only.
    if ((err as NodeJS.ErrnoException).code !== 'EROFS') throw err;
  }
  memoryStore = store;
}

/** Some authors have posts from before our feeds began and none since. They still get a page. */
function olderAuthors(): Author[] {
  const slugs = new Set(getOlder().map((o) => o.author));
  return PUBLIC_RESEARCH_FEEDS.filter((f) => slugs.has(f.authorSlug)).map(buildAuthorFromFeed);
}

let liveStore: { source: EngineStore; enriched: EnrichedStore } | null = null;

/** The snapshot the public site is built from. Recomputed only when the raw snapshot changes. */
export function getLiveStore(): EnrichedStore {
  const source = loadEngineStore();
  if (liveStore?.source !== source) liveStore = { source, enriched: enrichStore(source, getOlder(), olderAuthors(), getDeeper()) };
  return liveStore.enriched;
}

/** Newest first. */
export function getCalls(): Call[] {
  return [...getLiveStore().calls].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

/** What the company reported, quarter by quarter. */
export function getHistory(ticker: string): FinancialHistory | null {
  return getLiveStore().reported?.[ticker]?.history ?? null;
}

export function getNotes(ticker: string): FilingNote[] {
  return dropRepeats(getLiveStore().filings?.[ticker]?.notes ?? []);
}

export function getNoticeGap(ticker: string) {
  return noticeGap(getLiveStore().filings?.[ticker]);
}

/** The past year of reports, newest first, each with what the price did around the news. */
export function getResults(company: Company): ResultsEntry[] {
  const store = getLiveStore();
  const since = new Date(Date.parse(store.lastUpdatedAt) - FILING_DAYS * 86_400_000).toISOString().slice(0, 10);
  const notes = getNotes(company.ticker);
  return reportsSince(getHistory(company.ticker), since, isFinancialCompany(company)).map((report) => {
    const announced = announcedOn(report, notes);
    return { report, announced, reaction: reaction(getDailyBars(company.ticker), getDailyBars('SPY'), announced) };
  });
}

export interface ResultsRow {
  ticker: string;
  slug: string;
  name: string;
  end: string;
  announced: string;
  headline: string;
  flipped: { label: string; passes: boolean }[];
  stockPct: number | null;
  indexPct: number | null;
  calls: number;
  failing: number;
}

const RESULTS_SHOWN_DAYS = 120;

/** The newest report of every company, latest first. */
export function getLatestResults(): ResultsRow[] {
  const store = getLiveStore();
  const from = new Date(Date.parse(store.lastUpdatedAt) - RESULTS_SHOWN_DAYS * 86_400_000).toISOString().slice(0, 10);
  return store.companies
    .flatMap((c): ResultsRow[] => {
      const latest = getResults(c)[0];
      if (!latest || latest.announced < from) return [];
      const calls = getCallsForCompany(c.id);
      return [
        {
          ticker: c.ticker,
          slug: c.slug,
          name: c.name,
          end: latest.report.end,
          announced: latest.announced,
          headline: latest.report.headline,
          flipped: latest.report.flipped.map((f) => ({ label: f.label, passes: f.after === 'pass' })),
          stockPct: latest.reaction?.stockPct ?? null,
          indexPct: latest.reaction?.indexPct ?? null,
          calls: calls.length,
          failing: calls.filter((k) => k.health === 'broken').length,
        },
      ];
    })
    .sort((a, b) => b.announced.localeCompare(a.announced) || a.ticker.localeCompare(b.ticker));
}

/** Years with at least one scored call, newest first. */
export function getReviewYears(): number[] {
  return yearsWithCalls(getCalls()).filter((y) => (reviewYear(getLiveStore(), y)?.scored ?? 0) > 0);
}

/** In January the new year has a call or two, which says nothing yet, so the finished year stays in front. */
const MIN_CALLS_TO_LEAD = 10;

export function getLeadingReview(): YearReview | null {
  const reviews = getReviewYears().map((y) => reviewYear(getLiveStore(), y)!);
  return reviews.find((r) => r.scored >= MIN_CALLS_TO_LEAD) ?? reviews[0] ?? null;
}

export function getYearReview(year: string): YearReview | null {
  const review = /^\d{4}$/.test(year) ? reviewYear(getLiveStore(), Number(year)) : null;
  return review && review.scored > 0 ? review : null;
}

/** Every call whose entry we could verify, day by day, next to its index. */
export function getCallPaths(): CallPath[] {
  const store = getLiveStore();
  return store.calls.flatMap(
    (c) => callPath(c, store.dailyPrices[c.ticker] ?? [], store.dailyPrices[c.benchmarkTicker] ?? store.dailyPrices.SPY ?? []) ?? []
  );
}

/** Companies with enough in their filings to work out what the price needs. */
export function getValuationBases(): ValuationBase[] {
  const store = getLiveStore();
  return store.companies.flatMap((c) => valuationBase(c, store.reported?.[c.ticker]?.history ?? null) ?? []);
}

export function getCallsForCompany(companyId: string): Call[] {
  return getCalls().filter((c) => c.companyId === companyId);
}

export function getCallsForAuthor(authorId: string): Call[] {
  return getCalls().filter((c) => c.authorId === authorId);
}

/** Newest first. */
export const getOlderForAuthor = (slug: string): OlderCall[] => getLiveStore().older.filter((o) => o.author === slug);

const plain = (ticker: string) => ticker.toUpperCase().replace(/[./]/g, '-');
/** Newest first. */
export const getOlderOn = (ticker: string): OlderCall[] =>
  getLiveStore()
    .older.filter((o) => plain(o.ticker) === plain(ticker))
    .sort((a, b) => b.at.localeCompare(a.at));

export function getTrackRecord(authorId: string): TrackRecord {
  return getLiveStore().records.get(authorId)!;
}

export function getSetups() {
  return getLiveStore().setups;
}

/** What to know before a company reports. Null until its day is near. */
export function getPreview(company: Company): Preview | null {
  return buildPreview({
    company,
    entries: getResults(company),
    claims: getClaimsForCompany(company.id),
    calls: getCallsForCompany(company.id),
    notes: getNotes(company.ticker),
    dividend: readDividend(company, getHistory(company.ticker)),
    today: getLiveStore().lastUpdatedAt.slice(0, 10),
  });
}

let feed: { source: EnrichedStore; events: FeedEvent[] } | null = null;

/** Newest first. The notes before results are added here, because they depend on what day it is. */
export function getEvents(): FeedEvent[] {
  const store = getLiveStore();
  if (feed?.source !== store) {
    const today = store.lastUpdatedAt.slice(0, 10);
    const ahead = store.companies.flatMap((c) => previewEvent(c, getPreview(c), today));
    feed = { source: store, events: [...store.events, ...ahead].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)) };
  }
  return feed.events;
}

let coverage: { source: EnrichedStore; cards: CoverageCard[] } | null = null;

export function getCoverageCards(): CoverageCard[] {
  const store = getLiveStore();
  if (coverage?.source !== store) coverage = { source: store, cards: buildCoverageCards(store) };
  return coverage!.cards;
}

const buildCoverageCards = ({ companies, lastUpdatedAt }: EnrichedStore): CoverageCard[] => companies.map((c) => toCard(c, lastUpdatedAt));

/** Works for any company. One that nobody has pitched simply has no calls. */
export function toCard(c: Company, lastUpdatedAt: string, history = getHistory(c.ticker)): CoverageCard {
    const insiders = summarizeInsiders(c.insiderTrades ?? [], lastUpdatedAt);
    const dividend = readDividend(c, history);
    return {
    ticker: c.ticker,
    slug: c.slug,
    name: c.name,
    sector: c.sector,
    sectorSlug: c.sectorSlug,
    marketCapUsdM: c.marketCapUsdM,
    currentPrice: c.currentPrice,
    priceChange1dPct: c.priceChange1dPct,
    revenueGrowthYoyPct: c.revenueGrowthYoyPct,
    operatingMarginPct: c.operatingMarginPct,
    fcfYieldPct: c.fcfYieldPct,
    roicPct: c.roicPct,
    netDebtEbitda: c.netDebtEbitda,
    peRatio: c.peRatio,
    evEbitda: c.evEbitda,
    signal: c.signal?.score ?? null,
    dividend: dividend ? { status: dividend.now.status, words: coverWords(dividend, dividend.now), cut: dividendChange(dividend) === 'cut' } : null,
    insiderBuyUsd: insiders.buyUsd,
    insiderBuyers: insiders.buyers,
    nextReport: estimateNextReport(c, lastUpdatedAt)?.date ?? null,
    calls: getCallsForCompany(c.id).map((k) => ({
      id: k.id,
      direction: k.direction,
      authorFirm: k.authorFirm,
      authorSlug: k.authorSlug,
      publishedAt: k.publishedAt,
      entryPrice: k.entryPrice,
      alphaPct: k.alphaPct,
      returnPct: k.returnPct,
      health: k.health,
    })),
    };
}

export function getStockOptions(): StockOption[] {
  return getLiveStore()
    .companies.map((c) => ({ ticker: c.ticker, slug: c.slug, name: c.name }))
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
}

/** What the journal needs to stamp a note with the price and offer a sensible day to come back. */
export const toJournalStock = (c: Company): JournalStock => ({
  ticker: c.ticker,
  slug: c.slug,
  name: c.name,
  price: c.currentPrice,
  nextReport: estimateNextReport(c, getLiveStore().lastUpdatedAt)?.date ?? null,
});

export const getJournalStocks = (): JournalStock[] =>
  getLiveStore().companies.map(toJournalStock).sort((a, b) => a.ticker.localeCompare(b.ticker));

export function getCallById(id: string): Call | null {
  return getLiveStore().calls.find((c) => c.id === id) ?? null;
}

let calendar: { source: EnrichedStore; items: CalendarItem[] } | null = null;

export function getCalendar(): CalendarItem[] {
  const store = getLiveStore();
  if (calendar?.source !== store) {
    calendar = { source: store, items: buildCalendar(store.companies, store.calls, store.claims, store.lastUpdatedAt) };
  }
  return calendar!.items;
}

export function getAllCompanies(filters: ScreenerFilters = {}): Company[] {
  const store = getLiveStore();
  let list = store.companies
    .filter((c) => c.pitchCount > 0)
    .map((c) => ({
      ...c,
      insiderTradeCount: c.insiderTrades?.length ?? 0,
      insiderTrades: undefined,
    }));

  if (filters.q && filters.q.trim()) {
    const q = filters.q.trim().toLowerCase();
    list = list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.ticker.toLowerCase().includes(q) ||
        c.sector.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.themes.some((t) => t.toLowerCase().includes(q))
    );
  }

  if (filters.country && filters.country !== 'all') {
    list = list.filter(
      (c) => c.countrySlug === filters.country || c.country === filters.country
    );
  }

  if (filters.sector && filters.sector !== 'all') {
    list = list.filter(
      (c) => c.sectorSlug === filters.sector || c.sector === filters.sector
    );
  }

  if (filters.theme && filters.theme !== 'all') {
    list = list.filter((c) => c.themes.includes(filters.theme!));
  }

  if (filters.stance && filters.stance !== 'all') {
    if (filters.stance === 'long') {
      list = list.filter((c) => c.longCount > 0 && c.shortCount === 0);
    } else if (filters.stance === 'short') {
      list = list.filter((c) => c.shortCount > 0);
    } else if (filters.stance === 'debate') {
      list = list.filter((c) => c.longCount > 0 && c.shortCount > 0);
    }
  }

  switch (filters.sort) {
    case 'pitches':
      list.sort(
        (a, b) => b.pitchCount - a.pitchCount || b.convictionScore - a.convictionScore
      );
      break;
    case 'alpha':
      list.sort((a, b) => b.avgAlphaPct - a.avgAlphaPct);
      break;
    case 'latest':
      list.sort(
        (a, b) =>
          new Date(b.latestPitchAt).getTime() - new Date(a.latestPitchAt).getTime()
      );
      break;
    case 'az':
      list.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'conviction':
    default:
      list.sort((a, b) => b.convictionScore - a.convictionScore);
      break;
  }

  return list;
}

export function getCompanyBySlugOrTicker(slugOrTicker: string): Company | null {
  const store = getLiveStore();
  const normalized = decodeURIComponent(slugOrTicker).toLowerCase();
  return (
    store.companies.find(
      (c) =>
        c.slug.toLowerCase() === normalized ||
        c.ticker.toLowerCase() === normalized
    ) ?? null
  );
}

/**
 * Posts shown on the site: clear matches, and the ones an editor approved in REVIEWED_POSTS.
 */
export function getAllPitches(): Pitch[] {
  const store = getLiveStore();
  return store.pitches.filter((p) => p.status === 'published');
}

export function getPendingPitches(): Pitch[] {
  return getLiveStore().pitches.filter((p) => p.status === 'pending_review');
}

export function getPitchesForCompany(companyId: string): Pitch[] {
  return getAllPitches()
    .filter((p) => p.companyId === companyId)
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}

/** What the author said in the posts behind a call. The checks we add are left out. */
export function getSaid(call: Call): ThesisClaim[] {
  return getLiveStore().claims.filter((c) => c.origin === 'author' && call.pitchIds.includes(c.pitchId));
}

export function getClaimsForCompany(companyId: string): ThesisClaim[] {
  return getLiveStore()
    .claims.filter((c) => c.companyId === companyId)
    .sort((a, b) => a.claimOrder - b.claimOrder);
}

export function getDailyBars(ticker: string): DailyBar[] {
  return getLiveStore().dailyPrices[ticker] ?? [];
}

/** Closes of these stocks and of the index they are held against. */
export const barsWithIndex = (tickers: Iterable<string>): Record<string, DailyBar[]> =>
  Object.fromEntries([...new Set([...tickers, 'SPY'])].map((t) => [t, getDailyBars(t)]));

export function getBenchmarkBarsMap(
  tickers: string[] = ['IWM', 'SPY', 'QQQ', 'DIA', 'VTI', 'EWC']
): Record<string, DailyBar[]> {
  const prices = getLiveStore().dailyPrices;
  const out: Record<string, DailyBar[]> = {};
  for (const t of tickers) {
    const bars = prices[t];
    if (bars?.length) {
      out[t] = bars.slice(-275);
    }
  }
  return out;
}

export function getAlignedCompanyBenchmarkSeries(company: Company) {
  const pitches = getPitchesForCompany(company.id);
  const earliestEntry =
    pitches
      .map((p) => p.entryTradeDate)
      .filter((d): d is string => Boolean(d))
      .sort()[0] ?? null;

  const stockBars = getDailyBars(company.ticker);
  const benchBars =
    getDailyBars(company.benchmarkTicker).length > 0
      ? getDailyBars(company.benchmarkTicker)
      : getDailyBars('IWM');

  return buildAlignedBenchmarkSeries(earliestEntry, stockBars, benchBars);
}

export function getAllAuthors(): Author[] {
  return getLiveStore().authors;
}

export function getAuthorBySlug(slug: string): Author | null {
  const normalized = decodeURIComponent(slug).toLowerCase();
  return (
    getLiveStore().authors.find((a) => a.slug.toLowerCase() === normalized) ?? null
  );
}

export function getPitchesForAuthor(authorId: string): Pitch[] {
  return getAllPitches().filter((p) => p.authorId === authorId);
}

export function getEngineRuns(): EngineRun[] {
  return getLiveStore().engineRuns;
}

export function getTaxonomyFacets() {
  const store = getLiveStore();
  const countries = new Map<
    string,
    { name: string; slug: string; code: string; count: number; pitches: number }
  >();
  const sectors = new Map<
    string,
    { name: string; slug: string; count: number; pitches: number }
  >();
  const themes = new Map<string, { slug: string; count: number }>();

  for (const co of store.companies) {
    const c = countries.get(co.countrySlug) ?? {
      name: co.country,
      slug: co.countrySlug,
      code: co.countryCode,
      count: 0,
      pitches: 0,
    };
    c.count += 1;
    c.pitches += co.pitchCount;
    countries.set(co.countrySlug, c);

    const s = sectors.get(co.sectorSlug) ?? {
      name: co.sector,
      slug: co.sectorSlug,
      count: 0,
      pitches: 0,
    };
    s.count += 1;
    s.pitches += co.pitchCount;
    sectors.set(co.sectorSlug, s);

    for (const theme of co.themes) {
      const t = themes.get(theme) ?? { slug: theme, count: 0 };
      t.count += 1;
      themes.set(theme, t);
    }
  }

  return {
    countries: [...countries.values()].sort((a, b) => b.count - a.count),
    sectors: [...sectors.values()].sort((a, b) => b.count - a.count),
    themes: [...themes.values()].sort((a, b) => b.count - a.count),
  };
}

export function getPlatformStats() {
  const store = getLiveStore();
  const published = getAllPitches();
  const totalCompanies = store.companies.length;
  const totalPitches = published.length;
  const totalAuthors = store.authors.length;
  const totalClaims = store.claims.length;
  const intactClaims = store.claims.filter(
    (c) => c.status === 'on_track' || c.status === 'achieved'
  ).length;
  const brokenClaims = store.claims.filter((c) => c.status === 'broken').length;
  const avgAlpha =
    totalPitches > 0
      ? Math.round((published.reduce((s, p) => s + p.alphaPct, 0) / totalPitches) * 10) /
        10
      : 0;
  const strongConvictionCount = store.companies.filter(
    (c) => c.verdict === 'Strong Conviction'
  ).length;

  return {
    totalCompanies,
    totalPitches,
    totalAuthors,
    totalClaims,
    intactClaims,
    brokenClaims,
    avgAlpha,
    strongConvictionCount,
    lastUpdatedAt: store.lastUpdatedAt,
    latestRun: store.engineRuns[0] ?? null,
  };
}
