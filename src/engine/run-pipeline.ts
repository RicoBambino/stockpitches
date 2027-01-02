import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { canReadClaims, readPost } from '@/engine/read-post';
import { STANDARD_CHECKS } from '@/engine/standard-checks';
import { VERIFIED_THESIS_CLAIMS } from '@/data/verified-seed';
import { enrichStore } from '@/engine/enrich';
import { readHistory } from '@/engine/financial-history';
import { ingestPublicRssFeeds } from '@/engine/ingestors/rss-ingestor';
import { CORE_BENCHMARKS, getActiveMarketProvider, mergeDailyBars } from '@/engine/market-provider';
import { computeNextOpenReturn, computeOneDayChangePct } from '@/engine/returns';
import { applyIssuerProfile, withReported, type Reported } from '@/engine/reported';
import { recomputeAllMetrics } from '@/engine/scorer';
import { FLAGGED_RESTRICTED_SOURCES } from '@/engine/sources';
import {
  evaluateThesisClaim,
  fetchSecSnapshot,
} from '@/engine/thesis-evaluator';
import { loadEngineStore, saveEngineStore, STORE_PATH } from '@/lib/repository';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type {
  CallDirection,
  Company,
  DailyBar,
  EngineRun,
  EngineStore,
  Pitch,
  SecHighlight,
  ThesisClaim,
} from '@/lib/types';

const DAY_MS = 86_400_000;
const MIN_HISTORY_DAYS = 410; // covers at least 275 sessions
const HISTORY_LEAD_DAYS = 10; // sessions before a post, so that its next session is never the first bar

function deterministicUuid(seed: string): string {
  const hash = crypto.createHash('sha256').update(seed).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function runInBatches<T, R>(
  items: T[],
  batchSize: number,
  delayMs: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    const batchOut = await Promise.all(slice.map(fn));
    results.push(...batchOut);
    if (i + batchSize < items.length && delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return results;
}

/** The same three guardrails for every call. They are ours, never something the author claimed. */
export function buildStandardClaims(pitch: Pitch, direction: CallDirection): ThesisClaim[] {
  const checks = Object.entries(STANDARD_CHECKS).map(([metricKey, sides]) => ({
    claimType: metricKey === 'shares_change_yoy_pct' ? ('dilution_guardrail' as const) : ('xbrl_metric' as const),
    statement: sides[direction].statement,
    metricKey,
    operator: sides[direction].operator,
    targetValue: sides[direction].value,
  }));
  return checks.map((check, i) => ({
    ...check,
    id: deterministicUuid(`${pitch.id}:claim:${i + 1}`),
    pitchId: pitch.id,
    companyId: pitch.companyId,
    claimOrder: i + 1,
    deadlineDate: '2027-12-31',
    status: 'unresolved',
    latestObservedValue: null,
    latestEvidenceSummary: null,
    latestFilingUrl: null,
    latestFilingDate: null,
    updatedAt: new Date().toISOString(),
    origin: 'standard',
  }));
}

const THESIS_CLAIM_IDS = new Set(VERIFIED_THESIS_CLAIMS.map((c) => c.id));

/**
 * Claims written for a specific pitch stay as they are. Calls without any get the standard set for
 * their direction, and coverage gets none, because it takes no side that could be checked.
 */
export function assignClaims(stored: ThesisClaim[], pitches: Pitch[]): ThesisClaim[] {
  const thesis = stored
    .filter((c) => c.origin === 'thesis' || THESIS_CLAIM_IDS.has(c.id))
    .map((c) => ({ ...c, origin: 'thesis' as const }));
  const hasThesis = new Set(thesis.map((c) => c.pitchId));
  const storedById = new Map(stored.map((c) => [c.id, c]));

  const standard = pitches.flatMap((p) => {
    if (p.stance === 'watch' || hasThesis.has(p.id)) return [];
    return buildStandardClaims(p, p.stance).map((claim) => {
      const known = storedById.get(claim.id);
      const isSameCheck = known?.operator === claim.operator && known.targetValue === claim.targetValue;
      return known && isSameCheck ? { ...known, origin: 'standard' as const } : claim;
    });
  });
  return [...thesis, ...standard];
}

/** First day of price history needed: a full year, or from just before the earliest post. */
export function historyStart(publishedAts: string[], now = Date.now()): string {
  const starts = publishedAts.map((at) => Date.parse(at) - HISTORY_LEAD_DAYS * DAY_MS);
  return new Date(Math.min(now - MIN_HISTORY_DAYS * DAY_MS, ...starts)).toISOString().slice(0, 10);
}

/** Return fields of a post, cleared when it is coverage or its entry cannot be verified. */
export function measurePitch(
  pitch: Pitch,
  benchmarkTicker: string,
  dailyPrices: Record<string, DailyBar[]>
): Pitch {
  const ret =
    pitch.stance === 'watch'
      ? null
      : computeNextOpenReturn(
          pitch.publishedAt,
          pitch.stance,
          dailyPrices[pitch.companyTicker] ?? [],
          dailyPrices[benchmarkTicker] ?? []
        );
  return {
    ...pitch,
    benchmarkTicker,
    entryTradeDate: ret?.entryTradeDate ?? null,
    priceAtPitch: ret?.entryPriceOpen ?? 0,
    sp500AtPitch: ret?.benchmarkEntryOpen ?? 0,
    returnSincePitchPct: ret?.returnSincePitchPct ?? 0,
    sp500ReturnPct: ret?.benchmarkReturnPct ?? 0,
    alphaPct: ret?.alphaPct ?? 0,
  };
}

/** Earlier runs filled empty feed descriptions with "<title> — published by <firm>." */
export function withoutInventedText(pitch: Pitch): Pitch {
  const invented = /— (published|independent equity research) by .+\.$/;
  return {
    ...pitch,
    supportingQuote: invented.test(pitch.supportingQuote) ? '' : pitch.supportingQuote,
    summary: invented.test(pitch.summary) ? '' : pitch.summary,
  };
}

/** What a new snapshot would lose. A run only adds and refreshes, so anything listed here is a fault. */
export function findStoreLosses(before: EngineStore, after: EngineStore): string[] {
  const missing = (label: string, had: string[], has: string[]) => {
    const kept = new Set(has);
    const lost = had.filter((key) => !kept.has(key));
    return lost.length ? [`${lost.length} ${label} (${lost.slice(0, 5).join(', ')})`] : [];
  };
  const priced = (store: EngineStore) =>
    Object.keys(store.dailyPrices).filter((ticker) => store.dailyPrices[ticker].length > 0);
  const published = before.pitches.filter((p) => p.status === 'published').map((p) => p.id);
  // Rejecting or archiving a post is an editor's decision, not a loss
  const reviewed = after.pitches.filter((p) => p.status !== 'pending_review').map((p) => p.id);
  return [
    ...missing('published pitches', published, reviewed),
    ...missing(
      'companies',
      before.companies.map((c) => c.id),
      after.companies.map((c) => c.id)
    ),
    ...missing('priced tickers', priced(before), priced(after)),
  ];
}

export async function runAutonomousEngine(
  triggerSource: EngineRun['triggerSource'] = 'manual'
): Promise<EngineRun> {
  const startedAt = new Date();
  const logs: string[] = [];

  try {
    const store = loadEngineStore();
    const existingUrls = new Set(store.pitches.map((p) => p.canonicalUrl));

    // 1. Harvest all 50 verified public RSS/Atom feeds against the 10,000+ SEC EDGAR issuer universe
    const rssResult = await ingestPublicRssFeeds(
      store.companies,
      existingUrls,
      store.authors,
      { maxNewPerFeed: 3, maxNewCompaniesTotal: 55 }
    );
    logs.push(...rssResult.logs);

    const candidateCompanies = [...store.companies, ...rssResult.newCompanies];
    const candidateAuthors = [...store.authors, ...rssResult.newAuthors];

    // 2. Fetch TRUE daily OHLCV bars for all tracked + newly harvested tickers + 6 core benchmarks,
    // reaching back far enough that every post has its real entry session
    const provider = getActiveMarketProvider();
    const dailyPrices: Record<string, DailyBar[]> = { ...store.dailyPrices };

    const allPitches = [...rssResult.newPitches, ...store.pitches];
    const publishedByTicker = new Map<string, string[]>();
    for (const p of allPitches) {
      publishedByTicker.set(p.companyTicker, [...(publishedByTicker.get(p.companyTicker) ?? []), p.publishedAt]);
    }
    const coreBenchmarkTickers: string[] = CORE_BENCHMARKS.map((b) => b.ticker);
    for (const ticker of coreBenchmarkTickers) {
      publishedByTicker.set(ticker, allPitches.map((p) => p.publishedAt));
    }
    const tickersToFetch = Array.from(
      new Set([...coreBenchmarkTickers, ...candidateCompanies.map((c) => c.ticker)])
    );
    const unpriced: string[] = [];

    await runInBatches(tickersToFetch, 8, 100, async (ticker) => {
      const from = historyStart(publishedByTicker.get(ticker) ?? []);
      const fresh = await provider.fetchDailyHistory(ticker, from).catch(() => []);
      if (fresh.length < 2) {
        unpriced.push(ticker);
        return;
      }
      dailyPrices[ticker] = mergeDailyBars(store.dailyPrices[ticker] ?? [], fresh).filter(
        (b) => b.date >= from
      );
    });
    const pricesUpdated = tickersToFetch.length - unpriced.length;
    logs.push(
      `Market Data [${provider.name}]: refreshed daily OHLCV for ${pricesUpdated}/${tickersToFetch.length} symbols (incl. ${coreBenchmarkTickers.join(', ')})`
    );
    if (unpriced.length) logs.push(`Market Data: no new prices for ${unpriced.join(', ')}; stored history kept`);

    // Filter out any newly discovered company that failed to resolve valid market price history
    const existingCompanyIds = new Set(store.companies.map((c) => c.id));
    const validCompanies = candidateCompanies.filter(
      (c) => existingCompanyIds.has(c.id) || (dailyPrices[c.ticker]?.length ?? 0) >= 5
    );
    const validCompanyIds = new Set(validCompanies.map((c) => c.id));
    const validNewPitches = rssResult.newPitches.filter((p) => validCompanyIds.has(p.companyId));

    // 3. Fetch official SEC EDGAR XBRL, Form 4 insider trades & recent filings politely (batched)
    let secUpdated = 0;
    let totalForm4Trades = 0;
    const secUnavailable: string[] = [];
    // Companies EDGAR does not answer for keep what was read last time.
    const reported: Reported = { ...store.reported };
    const filingNotes = { ...store.filings };
    const reportedByCompany = new Map<
      string,
      { metrics: Record<string, number | null>; report: SecHighlight | null }
    >();

    const updatedCompaniesBase = await runInBatches(validCompanies, 4, 0, async (co) => {
      const bars = dailyPrices[co.ticker] ?? [];
      const latestBar = bars[bars.length - 1];
      const true1dChange = computeOneDayChangePct(bars);
      const sparkline = bars.slice(-30).map((b) => Number(b.adjClose.toFixed(2)));
      const livePrice = latestBar ? Number(latestBar.adjClose.toFixed(2)) : co.currentPrice;

      let next: Company = {
        ...co,
        currentPrice: livePrice,
        priceChange1dPct: bars.length >= 2 ? true1dChange : co.priceChange1dPct,
        sparkline: sparkline.length >= 2 ? sparkline : co.sparkline,
        updatedAt: new Date().toISOString(),
      };

      if (co.cik) {
        const sec = await fetchSecSnapshot(co.cik, co.id, { trades: co.insiderTrades, notes: store.filings?.[co.ticker] });
        if (sec.notes) filingNotes[co.ticker] = sec.notes;
        if (sec.fundamentals && sec.filings) secUpdated += 1;
        else secUnavailable.push(co.ticker);
        totalForm4Trades += (sec.insiderTrades ?? co.insiderTrades ?? []).length;

        next = { ...next, insiderTrades: sec.insiderTrades ?? next.insiderTrades };
        const known = reported[co.ticker];
        const figures = sec.fundamentals ?? known?.figures;
        const issuer = sec.issuer ?? known?.issuer ?? null;
        const filings = sec.filings
          ? { secHighlights: sec.filings.recent, reports: sec.filings.reports }
          : (known?.filings ?? { secHighlights: co.secHighlights, reports: co.reports ?? [] });
        if (figures) {
          const history = sec.facts ? readHistory(sec.facts, new Date().toISOString()) : (known?.history ?? null);
          reported[co.ticker] = { issuer, figures, filings, history };
        }
        next = figures ? withReported(next, reported[co.ticker]) : {
              ...applyIssuerProfile(next, issuer),
              secHighlights: filings.secHighlights.length ? filings.secHighlights : next.secHighlights,
              reports: filings.reports.length ? filings.reports : next.reports,
            };

        const facts = sec.fundamentals;
        if (facts) {
          if (sec.filings) {
            reportedByCompany.set(co.id, {
              metrics: {
                revenue_growth_yoy_pct: facts.revenueGrowthYoyPct,
                gross_margin_pct: facts.grossMarginPct,
                operating_margin_pct: facts.operatingMarginPct,
                net_debt_ebitda: next.netDebtEbitda,
                shares_change_yoy_pct: facts.sharesChangeYoyPct,
              },
              report: sec.filings.periodic,
            });
          }
        }
      }
      return next;
    });
    logs.push(
      `SEC EDGAR XBRL & Form 4: refreshed financials for ${secUpdated} issuers and hold ${totalForm4Trades} open-market insider trades`
    );
    if (secUnavailable.length) {
      logs.push(`SEC EDGAR: incomplete answer for ${secUnavailable.join(', ')}; stored figures kept`);
    }

    // 4. Read each post the way the site does, so the raw stance, claims and returns match it
    const rawPitches = [...validNewPitches, ...store.pitches].map(withoutInventedText);
    const site = enrichStore({
      ...store,
      companies: updatedCompaniesBase,
      authors: candidateAuthors,
      pitches: rawPitches,
      claims: [],
      dailyPrices: {},
    });
    const benchmarkFor = (companyId: string) => site.companyById.get(companyId)?.benchmarkTicker ?? 'IWM';
    const stanceById = new Map(site.pitches.map((p) => [p.id, p.stance]));
    const classifiedPitches = rawPitches.map((p) => ({ ...p, stance: stanceById.get(p.id) ?? p.stance }));

    // Only new posts are read, and only the part their feed gives away.
    const words = { ...store.words };
    const unread: string[] = [];
    let readCount = 0;
    await runInBatches(validNewPitches, 3, 0, async (p) => {
      const kind = site.pitches.find((s) => s.id === p.id)?.classification;
      const text = rssResult.texts.get(p.id);
      if (kind?.kind !== 'call' || !kind.direction || !text) return;
      const before = (dailyPrices[p.companyTicker] ?? []).filter((b) => b.date <= p.publishedAt.slice(0, 10)).at(-1);
      const read = await readPost({
        text,
        title: p.title,
        company: p.companyName,
        ticker: p.companyTicker,
        direction: kind.direction,
        publishedAt: p.publishedAt,
        price: before?.close ?? null,
      });
      if (read.note) unread.push(`${p.companyTicker}: ${read.note}`);
      if (read.words) {
        words[p.id] = read.words;
        readCount += 1;
      }
    });
    logs.push(`Author claims: found some in ${readCount} of ${validNewPitches.length} new posts${canReadClaims() ? '' : ' (price targets only, no reader is set up)'}`);
    if (unread.length) logs.push(`Author claims: could not read ${unread.join(', ')}`);

    let claimsEvaluated = 0;
    const updatedClaims = assignClaims(store.claims, classifiedPitches).map((claim) => {
      const reported = reportedByCompany.get(claim.companyId);
      if (!reported) return claim;
      const evaluated = evaluateThesisClaim(
        claim,
        reported.metrics,
        reported.report?.url ?? null,
        reported.report?.filedAt ?? null
      );
      if (evaluated.latestObservedValue !== null) claimsEvaluated += 1;
      return evaluated;
    });
    logs.push(
      `Living Thesis Evaluator: checked ${claimsEvaluated}/${updatedClaims.length} quantitative XBRL claims`
    );

    // 5. Compute exact NEXT-TRADING-DAY OPEN returns & real benchmark alpha for every call
    const mergedPitches = classifiedPitches.map((p) => measurePitch(p, benchmarkFor(p.companyId), dailyPrices));

    // Keep only authors who have at least 1 pitch
    const activeAuthorIds = new Set(mergedPitches.map((p) => p.authorId));
    const activeAuthors = candidateAuthors.filter((a) => activeAuthorIds.has(a.id));

    // 6. Recompute honest author stats, thesis health rollups, and company scores
    const recomputed = recomputeAllMetrics(
      updatedCompaniesBase.map((c) => ({ ...c, benchmarkTicker: benchmarkFor(c.id) })),
      activeAuthors,
      mergedPitches,
      updatedClaims
    );

    const completedAt = new Date();
    const durationMs = completedAt.getTime() - startedAt.getTime();
    const refreshed: Omit<EngineStore, 'engineRuns'> = {
      companies: recomputed.companies,
      authors: recomputed.authors,
      pitches: recomputed.pitches,
      claims: updatedClaims,
      dailyPrices,
      reported,
      filings: filingNotes,
      words,
      lastUpdatedAt: completedAt.toISOString(),
    };
    const top3 = enrichStore({ ...refreshed, engineRuns: [] })
      .companies.slice(0, 3)
      .map((c) => `${c.ticker} (${c.convictionScore})`)
      .join(', ');

    const runRecord: EngineRun = {
      id: `run-${startedAt.getTime()}`,
      triggerSource,
      startedAt: startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      status: 'completed',
      sourcesScanned: rssResult.sourcesScanned + 2,
      pitchesDiscovered: rssResult.pitchesDiscovered,
      pitchesInserted: validNewPitches.length,
      pricesUpdated,
      scoresRecomputed: recomputed.companies.length,
      durationMs,
      logSummary: `Harvested ${validNewPitches.length} new pitches across ${rssResult.sourcesScanned} feeds (${recomputed.companies.length} companies, ${recomputed.pitches.filter((p) => p.status === 'published').length} published pitches, ${totalForm4Trades} Form 4 trades, ${pricesUpdated} price histories). Top 3: ${top3}.`,
      details: logs,
    };

    const nextStore: EngineStore = {
      ...refreshed,
      engineRuns: [runRecord, ...store.engineRuns].slice(0, 25),
    };

    const losses = findStoreLosses(store, nextStore);
    if (losses.length) throw new Error(`snapshot not written, it would lose ${losses.join('; ')}`);
    saveEngineStore(nextStore);

    // Save transparent Harvest Report (flags paywalled & restricted sources)
    try {
      const reportPath = path.join(path.dirname(STORE_PATH), 'harvest-report.json');
      fs.writeFileSync(
        reportPath,
        JSON.stringify(
          {
            generatedAt: completedAt.toISOString(),
            pocCostUsdPerMonth: 0,
            totalCompanies: recomputed.companies.length,
            totalPublishedPitches: recomputed.pitches.filter((p) => p.status === 'published').length,
            totalPendingReviewPitches: recomputed.pitches.filter((p) => p.status === 'pending_review').length,
            totalPaywalledPitchesFlagged: recomputed.pitches.filter((p) => p.isPaywalledSource).length,
            totalForm4Trades,
            feedsTelemetry: rssResult.telemetry,
            flaggedRestrictedSources: FLAGGED_RESTRICTED_SOURCES,
          },
          null,
          2
        ),
        'utf-8'
      );
    } catch {
      // Read-only serverless fs ignores report file write
    }

    // 7. Full single-source-of-truth sync into Supabase `stockpitches` schema when service key is set
    const supabaseAdmin = createSupabaseAdminClient();
    if (supabaseAdmin) {
      const failures: string[] = [];
      const upsert = async (table: string, rows: object[], options?: { onConflict: string }) => {
        const { error } = await supabaseAdmin.from(table).upsert(rows, options);
        if (error) failures.push(`${table}: ${error.message}`);
      };

      await upsert(
        'authors',
        recomputed.authors.map((a) => ({
          id: a.id,
          slug: a.slug,
          name: a.name,
          firm: a.firm,
          author_type: a.authorType,
          website_url: a.websiteUrl,
          rss_url: a.rssUrl ?? null,
          twitter_handle: a.twitterHandle ?? null,
          bio: a.bio,
          focus_styles: a.focusStyles,
          pitch_count: a.pitchCount,
          hit_rate_pct: a.hitRatePct,
          avg_return_pct: a.avgReturnPct,
          avg_alpha_pct: a.avgAlphaPct,
          best_call_ticker: a.bestCallTicker,
          best_call_return_pct: a.bestCallReturnPct,
          verified: a.verified,
          updated_at: completedAt.toISOString(),
        }))
      );

      await upsert(
        'companies',
        recomputed.companies.map((c) => ({
          id: c.id,
          ticker: c.ticker,
          slug: c.slug,
          name: c.name,
          exchange: c.exchange,
          country: c.country,
          country_slug: c.countrySlug,
          country_code: c.countryCode,
          sector: c.sector,
          sector_slug: c.sectorSlug,
          industry: c.industry,
          cik: c.cik ?? null,
          currency: c.currency,
          benchmark_ticker: c.benchmarkTicker,
          current_price: c.currentPrice,
          price_change_1d_pct: c.priceChange1dPct,
          market_cap_usd_m: c.marketCapUsdM,
          pe_ratio: c.peRatio,
          ev_ebitda: c.evEbitda,
          fcf_yield_pct: c.fcfYieldPct,
          revenue_growth_yoy_pct: c.revenueGrowthYoyPct,
          operating_margin_pct: c.operatingMarginPct,
          roic_pct: c.roicPct,
          net_debt_ebitda: c.netDebtEbitda,
          diluted_shares: c.dilutedShares,
          ttm_revenue_usd_m: c.ttmRevenueUsdM,
          ttm_ebitda_usd_m: c.ttmEbitdaUsdM,
          ttm_fcf_usd_m: c.ttmFcfUsdM,
          upside_target_pct: c.upsideTargetPct,
          description: c.description,
          conviction_score: c.convictionScore,
          consensus_score: c.consensusScore,
          author_alpha_score: c.authorAlphaScore,
          quality_score: c.qualityScore,
          valuation_score: c.valuationScore,
          verdict: c.verdict,
          themes: c.themes,
          ai_summary: c.aiSummary,
          ai_bull_case: c.aiBullCase,
          ai_bear_case: c.aiBearCase,
          ai_catalysts: c.aiCatalysts,
          ai_risks: c.aiRisks,
          sec_highlights: c.secHighlights,
          sparkline: c.sparkline,
          pitch_count: c.pitchCount,
          long_count: c.longCount,
          short_count: c.shortCount,
          avg_alpha_pct: c.avgAlphaPct,
          latest_pitch_at: c.latestPitchAt,
          xbrl_updated_at: completedAt.toISOString(),
          updated_at: completedAt.toISOString(),
        }))
      );

      await upsert(
        'pitches',
        recomputed.pitches.map((p) => ({
          id: p.id,
          slug: p.slug,
          status: p.status,
          company_id: p.companyId,
          company_ticker: p.companyTicker,
          company_name: p.companyName,
          author_id: p.authorId,
          author_slug: p.authorSlug,
          author_name: p.authorName,
          author_firm: p.authorFirm,
          title: p.title,
          canonical_url: p.canonicalUrl,
          source_name: p.sourceName,
          source_type: p.sourceType,
          stance: p.stance,
          investment_style: p.investmentStyle,
          published_at: p.publishedAt,
          supporting_quote: p.supportingQuote,
          entry_trade_date: p.entryTradeDate,
          entry_price_open: p.priceAtPitch,
          price_at_pitch: p.priceAtPitch,
          target_price: p.targetPrice,
          benchmark_ticker: p.benchmarkTicker,
          benchmark_entry_open: p.sp500AtPitch,
          sp500_at_pitch: p.sp500AtPitch,
          return_since_pitch_pct: p.returnSincePitchPct,
          sp500_return_pct: p.sp500ReturnPct,
          alpha_pct: p.alphaPct,
          thesis_health: p.thesisHealth,
          summary: p.summary,
          bull_points: p.bullPoints,
          bear_points: p.bearPoints,
          catalysts: p.catalysts,
          is_paywalled_source: p.isPaywalledSource,
          is_ai_generated: p.isAiGenerated,
          quality_rating: p.qualityRating,
        }))
      );

      await upsert(
        'thesis_claims',
        updatedClaims.map((cl) => ({
          id: cl.id,
          pitch_id: cl.pitchId,
          company_id: cl.companyId,
          claim_order: cl.claimOrder,
          claim_type: cl.claimType,
          statement: cl.statement,
          metric_key: cl.metricKey,
          operator: cl.operator,
          target_value: cl.targetValue,
          deadline_date: cl.deadlineDate,
          status: cl.status,
          latest_observed_value: cl.latestObservedValue,
          latest_evidence_summary: cl.latestEvidenceSummary,
          latest_filing_url: cl.latestFilingUrl,
          latest_filing_date: cl.latestFilingDate,
          updated_at: cl.updatedAt,
        }))
      );

      const insiderRows = recomputed.companies.flatMap((c) =>
        (c.insiderTrades ?? []).map((t) => ({
          id: t.id,
          company_id: t.companyId,
          insider_name: t.insiderName,
          insider_role: t.insiderRole,
          transaction_date: t.transactionDate,
          transaction_type: t.transactionType,
          shares: t.shares,
          value_usd: t.valueUsd,
          filing_url: t.filingUrl,
          accession_number: t.accessionNumber,
        }))
      );
      if (insiderRows.length > 0) {
        await upsert('insider_trades', insiderRows, {
          onConflict: 'accession_number,transaction_date,transaction_type',
        });
      }

      await upsert('engine_runs', [
        {
          id: runRecord.id,
          trigger_source: runRecord.triggerSource,
          started_at: runRecord.startedAt,
          completed_at: runRecord.completedAt,
          status: runRecord.status,
          sources_scanned: runRecord.sourcesScanned,
          pitches_discovered: runRecord.pitchesDiscovered,
          pitches_inserted: runRecord.pitchesInserted,
          prices_updated: runRecord.pricesUpdated,
          scores_recomputed: runRecord.scoresRecomputed,
          duration_ms: runRecord.durationMs,
          log_summary: runRecord.logSummary,
          details: runRecord.details ?? [],
        },
      ]);

      if (failures.length) {
        // The snapshot is already saved, so the run still counts; the copy catches up next time
        const errorMessage = `Supabase sync incomplete: ${failures.join('; ')}`;
        return { ...runRecord, status: 'partial', details: [...logs, errorMessage], errorMessage };
      }
    }

    return runRecord;
  } catch (err) {
    const completedAt = new Date();
    const message = err instanceof Error ? err.message : 'Unknown engine error';
    return {
      id: `run-${startedAt.getTime()}`,
      triggerSource,
      startedAt: startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      status: 'failed',
      sourcesScanned: 0,
      pitchesDiscovered: 0,
      pitchesInserted: 0,
      pricesUpdated: 0,
      scoresRecomputed: 0,
      durationMs: completedAt.getTime() - startedAt.getTime(),
      logSummary: `Engine run failed: ${message}`,
      details: logs,
      errorMessage: message,
    };
  }
}
