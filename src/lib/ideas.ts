import { getCalls, getLiveStore } from '@/lib/repository';
import { DEFAULT_RULES, simulate, type SimResult } from '@/engine/simulator';
import type { Call, CallDirection, CallStatus, ThesisHealth } from '@/lib/types';

/** A flat, serializable line for the ledger. */
export interface IdeaRow {
  id: string;
  ticker: string;
  slug: string;
  name: string;
  sector: string;
  sectorSlug: string;
  direction: CallDirection | null;
  authorFirm: string;
  authorSlug: string;
  publishedAt: string;
  returnPct: number | null;
  alphaPct: number | null;
  benchmark: string;
  status: CallStatus;
  health: ThesisHealth;
  signal: number | null;
  followUps: number;
}

export function toIdeaRow(call: Call): IdeaRow {
  return {
    id: call.id,
    ticker: call.ticker,
    slug: call.companySlug,
    name: call.companyName,
    sector: call.sector,
    sectorSlug: call.sectorSlug,
    direction: call.direction,
    authorFirm: call.authorFirm,
    authorSlug: call.authorSlug,
    publishedAt: call.publishedAt,
    returnPct: call.early?.returnPct ?? call.returnPct,
    alphaPct: call.early?.alphaPct ?? call.alphaPct,
    benchmark: call.early?.benchmark ?? call.benchmarkTicker,
    status: call.status,
    health: call.health,
    signal: getLiveStore().companyById.get(call.companyId)?.signal?.score ?? null,
    followUps: call.followUpCount,
  };
}

/** Every call, then every covered company that was discussed without a clear call. */
export function getIdeaRows(): IdeaRow[] {
  const calls = getCalls();
  const called = new Set(calls.map((c) => c.companyId));
  const { companies, pitches } = getLiveStore();
  const mentions = companies.flatMap((c): IdeaRow[] => {
    if (called.has(c.id)) return [];
    const post = pitches
      .filter((p) => p.companyId === c.id && p.status === 'published')
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0];
    if (!post) return [];
    return [
      {
        id: `mention:${c.id}`,
        ticker: c.ticker,
        slug: c.slug,
        name: c.name,
        sector: c.sector,
        sectorSlug: c.sectorSlug,
        direction: null,
        authorFirm: post.authorFirm,
        authorSlug: post.authorSlug,
        publishedAt: post.publishedAt,
        returnPct: null,
        alphaPct: null,
        benchmark: c.benchmarkTicker,
        status: 'too_new',
        health: 'pending_filings',
        signal: null,
        followUps: 0,
      },
    ];
  });
  return [...calls.map(toIdeaRow), ...mentions];
}

let study: { source: object; result: SimResult } | null = null;

/** The honest headline: the same $1,000 in every long call, held to today. */
export function getEveryCallStudy(): SimResult {
  const store = getLiveStore();
  if (study?.source !== store) {
    study = { source: store, result: simulate(store.calls, store.dailyPrices, DEFAULT_RULES) };
  }
  return study!.result;
}
