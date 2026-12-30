import type { FeedEvent } from '@/engine/events';
import type { Setup, SetupRow } from '@/engine/setups';
import type { Author, Call, Company, TrackRecord } from '@/lib/types';

/**
 * Our price data is licensed for showing results, not for passing on. These lists name every field
 * that may leave the building, so a new price field on a record stays private by default. That also
 * covers figures a price can be worked out from, such as market value and price to earnings.
 */

export const callOut = (c: Call) => ({
  id: c.id,
  ticker: c.ticker,
  company: c.companyName,
  slug: c.companySlug,
  sector: c.sector,
  author: c.authorFirm,
  authorSlug: c.authorSlug,
  direction: c.direction,
  basis: c.basis,
  headline: c.headline,
  sourceUrl: c.sourceUrl,
  paywalled: c.isPaywalledSource,
  publishedAt: c.publishedAt,
  followUps: c.followUpCount,
  status: c.status,
  entryDate: c.entryDate,
  sessionsOpen: c.sessionsOpen,
  benchmark: c.benchmarkTicker,
  returnPct: c.returnPct,
  benchmarkPct: c.benchmarkPct,
  alphaPct: c.alphaPct,
  bestPct: c.bestPct,
  worstPct: c.worstPct,
  moveSinceEntryPct: c.priceVsEntryPct,
  checks: c.health,
  horizons: Object.fromEntries(
    (['1M', '3M', '6M', '1Y'] as const).map((key) => {
      const h = c.horizons[key];
      return [key, h ? { returnPct: h.returnPct, benchmarkPct: h.benchmarkPct, alphaPct: h.alphaPct } : null];
    })
  ),
});

/** A spreadsheet reads better with one plain column per number. */
export const callRow = ({ horizons, ...call }: ReturnType<typeof callOut>) => ({
  ...call,
  ...Object.fromEntries(
    Object.entries(horizons).flatMap(([key, h]) => [
      [`return${key}Pct`, h?.returnPct ?? null],
      [`alpha${key}Pct`, h?.alphaPct ?? null],
    ])
  ),
});

export const authorOut = (a: Author, r: TrackRecord) => ({
  slug: a.slug,
  name: a.name,
  publication: a.firm,
  type: a.authorType,
  websiteUrl: a.websiteUrl,
  scoredCalls: r.scoredCalls,
  openCalls: r.openCalls,
  unscoredCalls: r.unscoredCalls,
  hitRatePct: r.hitRatePct,
  hitRateLowPct: r.hitRateLowPct,
  hitRateHighPct: r.hitRateHighPct,
  avgAlphaPct: r.avgAlphaPct,
  medianAlphaPct: r.medianAlphaPct,
  avgReturnPct: r.avgReturnPct,
  skillScore: r.skillScore,
  sample: r.tier,
  best: r.best && { ticker: r.best.ticker, alphaPct: r.best.alphaPct },
  worst: r.worst && { ticker: r.worst.ticker, alphaPct: r.worst.alphaPct },
});

/** Target events quote the target and the entry price in words, so they get a plain sentence instead. */
export const eventOut = (e: FeedEvent) => ({
  id: e.id,
  type: e.type,
  date: e.date,
  ticker: e.ticker,
  company: e.companyName,
  slug: e.companySlug,
  title: e.type === 'target_reached' ? `${e.companyName} reached a target set by its author` : e.title,
  detail: e.type === 'target_reached' ? '' : e.detail,
  tone: e.tone,
  sourceUrl: e.sourceUrl,
});

const setupRowOut = (r: SetupRow) => ({
  ticker: r.ticker,
  company: r.companyName,
  slug: r.companySlug,
  sector: r.sector,
  direction: r.direction,
  authors: r.authors.map((a) => a.firm),
  entryDate: r.entryDate,
  moveSinceEntryPct: r.priceVsEntryPct,
  alphaPct: r.alphaPct,
  signal: r.signal,
  checks: r.health,
  why: r.why,
});

export const setupOut = (s: Setup) => ({
  id: s.id,
  title: s.title,
  question: s.question,
  description: s.description,
  rows: s.rows.map(setupRowOut),
});

/** Field names match what this endpoint has always returned. Only the prices are gone. */
export const companyOut = (c: Company) => ({
  id: c.id,
  ticker: c.ticker,
  slug: c.slug,
  name: c.name,
  exchange: c.exchange,
  country: c.country,
  sector: c.sector,
  industry: c.industry,
  cik: c.cik ?? null,
  currency: c.currency,
  benchmarkTicker: c.benchmarkTicker,
  themes: c.themes,
  priceChange1dPct: c.priceChange1dPct,
  revenueGrowthYoyPct: c.revenueGrowthYoyPct,
  operatingMarginPct: c.operatingMarginPct,
  roicPct: c.roicPct,
  netDebtEbitda: c.netDebtEbitda,
  convictionScore: c.convictionScore,
  verdict: c.verdict,
  signal: c.signal?.score ?? null,
  signalCoveragePct: c.signal?.coveragePct ?? null,
  direction: c.signal?.direction ?? null,
  pitchCount: c.pitchCount,
  longCount: c.longCount,
  shortCount: c.shortCount,
  avgAlphaPct: c.avgAlphaPct,
  latestPitchAt: c.latestPitchAt,
  updatedAt: c.updatedAt,
});
