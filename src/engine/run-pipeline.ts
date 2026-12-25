import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ingestPublicRssFeeds } from '@/engine/ingestors/rss-ingestor';
import { CORE_BENCHMARKS, getActiveMarketProvider } from '@/engine/market-provider';
import { computeNextOpenReturn, computeOneDayChangePct } from '@/engine/returns';
import { recomputeAllMetrics } from '@/engine/scorer';
import { FLAGGED_RESTRICTED_SOURCES } from '@/engine/sources';
import {
  computeValuationRatios,
  evaluateThesisClaim,
  fetchSecXbrlSnapshot,
} from '@/engine/thesis-evaluator';
import { loadEngineStore, saveEngineStore } from '@/lib/repository';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { Company, DailyBar, EngineRun, Pitch, ThesisClaim } from '@/lib/types';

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

function buildBaselineClaimsForPitch(pitch: Pitch, company: Company): ThesisClaim[] {
  const nowIso = new Date().toISOString();
  const isShort = pitch.stance === 'short';
  const claims: ThesisClaim[] = [
    {
      id: deterministicUuid(`${pitch.id}:claim:1`),
      pitchId: pitch.id,
      companyId: company.id,
      claimOrder: 1,
      claimType: 'xbrl_metric',
      statement: isShort
        ? `Short Guardrail: YoY revenue growth stays muted (≤ 10.0%) in official SEC filings.`
        : `Top-line momentum holds positive (≥ 3.0% YoY revenue growth) in official SEC filings.`,
      metricKey: 'revenue_growth_yoy_pct',
      operator: isShort ? '<=' : '>=',
      targetValue: isShort ? 10 : 3,
      deadlineDate: '2027-12-31',
      status: 'unresolved',
      latestObservedValue: null,
      latestEvidenceSummary: null,
      latestFilingUrl: null,
      latestFilingDate: null,
      updatedAt: nowIso,
    },
    {
      id: deterministicUuid(`${pitch.id}:claim:2`),
      pitchId: pitch.id,
      companyId: company.id,
      claimOrder: 2,
      claimType: 'xbrl_metric',
      statement: isShort
        ? `Short Guardrail: GAAP operating margin remains pressured (≤ 10.0%).`
        : `GAAP operating profitability remains intact (≥ 8.0% operating margin).`,
      metricKey: 'operating_margin_pct',
      operator: isShort ? '<=' : '>=',
      targetValue: isShort ? 10 : 8,
      deadlineDate: '2027-12-31',
      status: 'unresolved',
      latestObservedValue: null,
      latestEvidenceSummary: null,
      latestFilingUrl: null,
      latestFilingDate: null,
      updatedAt: nowIso,
    },
    {
      id: deterministicUuid(`${pitch.id}:claim:3`),
      pitchId: pitch.id,
      companyId: company.id,
      claimOrder: 3,
      claimType: 'dilution_guardrail',
      statement: isShort
        ? `Watch share count expansion / capital raises (dilution tracking).`
        : `Diluted share count stays disciplined (≤ 2.5% YoY dilution).`,
      metricKey: 'shares_change_yoy_pct',
      operator: isShort ? '>=' : '<=',
      targetValue: isShort ? 0 : 2.5,
      deadlineDate: '2027-12-31',
      status: 'unresolved',
      latestObservedValue: null,
      latestEvidenceSummary: null,
      latestFilingUrl: null,
      latestFilingDate: null,
      updatedAt: nowIso,
    },
  ];
  return claims;
}

export async function runAutonomousEngine(
  triggerSource: EngineRun['triggerSource'] = 'manual'
): Promise<EngineRun> {
  const startedAt = new Date();
  const store = loadEngineStore();
  const existingUrls = new Set(store.pitches.map((p) => p.canonicalUrl));
  const logs: string[] = [];

  try {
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

    // 2. Fetch TRUE daily OHLCV bars (latest ~275 trading days = 1Y+) for all tracked + newly harvested tickers + 6 core benchmarks
    const provider = getActiveMarketProvider();
    const fromDate = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
    const dailyPrices: Record<string, DailyBar[]> = { ...store.dailyPrices };

    const coreBenchmarkTickers = CORE_BENCHMARKS.map((b) => b.ticker);
    const tickersToFetch = Array.from(
      new Set([...coreBenchmarkTickers, ...candidateCompanies.map((c) => c.ticker)])
    );
    let pricesUpdated = 0;

    await runInBatches(tickersToFetch, 8, 100, async (ticker) => {
      const bars = await provider.fetchDailyHistory(ticker, fromDate);
      if (bars.length >= 2) {
        dailyPrices[ticker] = bars.slice(-275);
        pricesUpdated += 1;
      }
    });
    logs.push(
      `Market Data [${provider.name}]: refreshed 1Y+ daily OHLCV for ${pricesUpdated}/${tickersToFetch.length} symbols (incl. ${coreBenchmarkTickers.join(', ')})`
    );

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
    const xbrlByCompany = new Map<string, Awaited<ReturnType<typeof fetchSecXbrlSnapshot>>>();

    const updatedCompaniesBase = await runInBatches(validCompanies, 4, 150, async (co) => {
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
        const snap = await fetchSecXbrlSnapshot(co.cik, co.id);
        xbrlByCompany.set(co.id, snap);
        if (snap.recentFilings.length > 0 || snap.revenueUsdM !== null || snap.equityUsdM !== null) {
          secUpdated += 1;
          totalForm4Trades += snap.insiderTrades.length;
          const ratios = computeValuationRatios(livePrice, next.marketCapUsdM, snap);
          next = {
            ...next,
            marketCapUsdM: ratios.marketCapUsdM,
            benchmarkTicker: ratios.marketCapUsdM >= 5000 ? 'SPY' : 'IWM',
            enterpriseValueUsdM: ratios.enterpriseValueUsdM,
            cashUsdM: snap.cashUsdM,
            totalDebtUsdM: snap.totalDebtUsdM,
            priceToBook: ratios.priceToBook,
            peRatio: ratios.peRatio,
            evEbitda: ratios.evEbitda,
            fcfYieldPct: ratios.fcfYieldPct,
            roicPct: ratios.roicPct,
            netDebtEbitda: ratios.netDebtEbitda,
            ttmRevenueUsdM: snap.revenueUsdM ?? next.ttmRevenueUsdM,
            ttmEbitdaUsdM: snap.ebitdaUsdM ?? next.ttmEbitdaUsdM,
            ttmFcfUsdM: snap.fcfUsdM ?? next.ttmFcfUsdM,
            revenueGrowthYoyPct: snap.revenueGrowthYoyPct ?? next.revenueGrowthYoyPct,
            operatingMarginPct: snap.operatingMarginPct ?? next.operatingMarginPct,
            dilutedShares: snap.dilutedShares ?? next.dilutedShares,
            secHighlights: snap.recentFilings.length ? snap.recentFilings : next.secHighlights,
            insiderTrades: snap.insiderTrades,
          };
        }
      }
      return next;
    });
    logs.push(
      `SEC EDGAR XBRL & Form 4: refreshed financials for ${secUpdated} issuers and parsed ${totalForm4Trades} open-market insider trades`
    );

    const companyById = new Map(updatedCompaniesBase.map((c) => [c.id, c]));

    // 4. Provision baseline SEC XBRL claims for newly harvested pitches & evaluate ALL claims
    const existingClaimPitchIds = new Set(store.claims.map((cl) => cl.pitchId));
    const newlyGeneratedClaims = validNewPitches.flatMap((p) => {
      if (existingClaimPitchIds.has(p.id)) return [];
      const co = companyById.get(p.companyId);
      return co ? buildBaselineClaimsForPitch(p, co) : [];
    });

    let claimsEvaluated = 0;
    const allClaims = [...store.claims, ...newlyGeneratedClaims];
    const updatedClaims = allClaims.map((claim) => {
      const snap = xbrlByCompany.get(claim.companyId);
      if (!snap) return claim;
      const evaluated = evaluateThesisClaim(
        claim,
        {
          revenue_growth_yoy_pct: snap.revenueGrowthYoyPct,
          gross_margin_pct: snap.grossMarginPct,
          operating_margin_pct: snap.operatingMarginPct,
          net_debt_ebitda: snap.netDebtEbitda,
          shares_change_yoy_pct: snap.sharesChangeYoyPct,
        },
        snap.latestFilingUrl,
        snap.latestFilingDate
      );
      if (evaluated.latestObservedValue !== null) claimsEvaluated += 1;
      return evaluated;
    });
    logs.push(
      `Living Thesis Evaluator: checked ${claimsEvaluated}/${updatedClaims.length} quantitative XBRL claims`
    );

    // 5. Compute exact NEXT-TRADING-DAY OPEN returns & real benchmark alpha for every pitch
    const mergedPitches = [...validNewPitches, ...store.pitches].map((pitch) => {
      const co = companyById.get(pitch.companyId);
      const benchTicker = co?.benchmarkTicker || pitch.benchmarkTicker || 'IWM';
      const stockBars = dailyPrices[pitch.companyTicker] ?? [];
      const benchBars = dailyPrices[benchTicker] ?? dailyPrices['IWM'] ?? [];
      const ret = computeNextOpenReturn(pitch.publishedAt, pitch.stance, stockBars, benchBars);
      if (!ret) return { ...pitch, benchmarkTicker: benchTicker };
      return {
        ...pitch,
        benchmarkTicker: benchTicker,
        entryTradeDate: ret.entryTradeDate,
        priceAtPitch: ret.entryPriceOpen,
        sp500AtPitch: ret.benchmarkEntryOpen,
        returnSincePitchPct: ret.returnSincePitchPct,
        sp500ReturnPct: ret.benchmarkReturnPct,
        alphaPct: ret.alphaPct,
      };
    });

    // Keep only authors who have at least 1 pitch
    const activeAuthorIds = new Set(mergedPitches.map((p) => p.authorId));
    const activeAuthors = candidateAuthors.filter((a) => activeAuthorIds.has(a.id));

    // 6. Recompute honest author stats, thesis health rollups, and company scores
    const recomputed = recomputeAllMetrics(
      updatedCompaniesBase,
      activeAuthors,
      mergedPitches,
      updatedClaims
    );

    const completedAt = new Date();
    const durationMs = completedAt.getTime() - startedAt.getTime();
    const top3 = recomputed.companies
      .slice(0, 3)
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
      logSummary: `Harvested ${validNewPitches.length} new pitches across ${rssResult.sourcesScanned} feeds (${recomputed.companies.length} companies, ${recomputed.pitches.filter((p) => p.status === 'published').length} published pitches, ${totalForm4Trades} Form 4 trades, ${pricesUpdated} 2Y OHLCV feeds). Top 3: ${top3}.`,
      details: logs,
    };

    const nextStore = {
      companies: recomputed.companies,
      authors: recomputed.authors,
      pitches: recomputed.pitches,
      claims: updatedClaims,
      dailyPrices,
      engineRuns: [runRecord, ...store.engineRuns].slice(0, 25),
      lastUpdatedAt: completedAt.toISOString(),
    };

    saveEngineStore(nextStore);

    // Save transparent Harvest Report (flags paywalled & restricted sources)
    try {
      const reportPath = path.join(process.cwd(), 'data', 'harvest-report.json');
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
      await supabaseAdmin.from('authors').upsert(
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

      await supabaseAdmin.from('companies').upsert(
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

      await supabaseAdmin.from('pitches').upsert(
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

      await supabaseAdmin.from('thesis_claims').upsert(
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
        await supabaseAdmin
          .from('insider_trades')
          .upsert(insiderRows, { onConflict: 'accession_number,transaction_date,transaction_type' });
      }

      await supabaseAdmin.from('engine_runs').upsert({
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
      });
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
