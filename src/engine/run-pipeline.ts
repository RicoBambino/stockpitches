import { ingestPublicRssFeeds } from '@/engine/ingestors/rss-ingestor';
import { refreshMarketAndSecData } from '@/engine/ingestors/market-and-sec';
import { recomputeAllMetrics } from '@/engine/scorer';
import { synthesizeCompanyDossier } from '@/engine/synthesizer';
import { loadEngineStore, saveEngineStore } from '@/lib/repository';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { EngineRun } from '@/lib/types';

export async function runAutonomousEngine(
  triggerSource: EngineRun['triggerSource'] = 'manual'
): Promise<EngineRun> {
  const startedAt = new Date();
  const store = loadEngineStore();
  const existingUrls = new Set(store.pitches.map((p) => p.canonicalUrl));
  const logs: string[] = [];

  try {
    // 1. Discover & parse new public pitches from RSS / Substack / Fund Letter feeds
    const rssResult = await ingestPublicRssFeeds(store.companies, existingUrls);
    logs.push(...rssResult.logs);

    // 2. Refresh live split-adjusted market quotes, 1Y sparklines & official SEC EDGAR filings
    const marketResult = await refreshMarketAndSecData(store.companies, store.pitches);
    logs.push(...marketResult.logs);

    // 3. Merge newly ingested pitches
    const mergedPitches = [...rssResult.newPitches, ...marketResult.pitches];

    // 4. Recompute Return-Since-Pitch, S&P 500 Alpha, Author Leaderboards, and 4-Pillar Conviction Scores
    const recomputed = recomputeAllMetrics(
      marketResult.companies,
      store.authors,
      mergedPitches
    );

    // 5. Run AI/deterministic synthesis for any newly pitched companies
    const touchedCompanyIds = new Set(rssResult.newPitches.map((p) => p.companyId));
    const synthesizedCompanies = await Promise.all(
      recomputed.companies.map(async (co) => {
        if (!touchedCompanyIds.has(co.id) && co.aiSummary) return co;
        const coPitches = recomputed.pitches.filter((p) => p.companyId === co.id);
        const patch = await synthesizeCompanyDossier(co, coPitches);
        return { ...co, ...patch };
      })
    );

    const completedAt = new Date();
    const durationMs = completedAt.getTime() - startedAt.getTime();
    const top3 = synthesizedCompanies
      .slice(0, 3)
      .map((c) => `${c.ticker} (${c.convictionScore})`)
      .join(', ');

    logs.push(`Conviction Engine: Recomputed ${synthesizedCompanies.length} stocks — Top 3: ${top3}`);

    const runRecord: EngineRun = {
      id: `run-${startedAt.getTime()}`,
      triggerSource,
      startedAt: startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      status: 'completed',
      sourcesScanned: rssResult.sourcesScanned + 2, // + Yahoo Finance + SEC EDGAR
      pitchesDiscovered: rssResult.pitchesDiscovered,
      pitchesInserted: rssResult.newPitches.length,
      pricesUpdated: marketResult.pricesUpdated,
      scoresRecomputed: synthesizedCompanies.length,
      durationMs,
      logSummary: `Scanned ${rssResult.sourcesScanned + 2} live sources, discovered ${rssResult.pitchesDiscovered} pitch matches (${rssResult.newPitches.length} new), refreshed ${marketResult.pricesUpdated} quotes & ${marketResult.secUpdated} SEC feeds, recomputed ${synthesizedCompanies.length} Conviction Scores. Top 3: ${top3}.`,
      details: logs,
    };

    const nextStore = {
      companies: synthesizedCompanies,
      authors: recomputed.authors,
      pitches: recomputed.pitches,
      engineRuns: [runRecord, ...store.engineRuns].slice(0, 25),
      lastUpdatedAt: completedAt.toISOString(),
    };

    saveEngineStore(nextStore);

    // Optional: Sync engine run to Supabase `stockpitches` schema if service key is configured
    const supabaseAdmin = createSupabaseAdminClient();
    if (supabaseAdmin) {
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
    };
  }
}
