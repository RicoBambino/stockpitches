import type { Call, Pitch, SampleTier, TrackRecord } from '@/lib/types';

const round1 = (v: number) => Math.round(v * 10) / 10;
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** 95% Wilson score interval, which stays honest at the tiny samples newsletters have. */
export function wilsonInterval(hits: number, n: number, z = 1.96): { low: number; high: number } | null {
  if (n === 0) return null;
  const p = hits / n;
  const z2 = z * z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (z / (1 + z2 / n)) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

export const MIN_CALLS_TO_RANK = 3;
/** Weight of the "no skill" prior: with this many calls, half of the average alpha counts. */
const PRIOR_CALLS = 5;

export function sampleTier(scoredCalls: number): SampleTier {
  if (scoredCalls >= 15) return 'established';
  if (scoredCalls >= MIN_CALLS_TO_RANK) return 'emerging';
  return 'insufficient';
}

/** The part of a call a record is made of, so a reader's own calls can be measured the same way. */
export type RecordedCall = Pick<Call, 'authorId' | 'status' | 'alphaPct' | 'returnPct' | 'horizons' | 'ticker' | 'companySlug'>;

export function computeTrackRecord(authorId: string, calls: RecordedCall[], posts: Pitch[]): TrackRecord {
  const mine = calls.filter((c) => c.authorId === authorId);
  const scored = mine.filter((c) => c.status === 'scored' && c.alphaPct !== null);
  // One 100%+ winner should not carry an average, so extremes are capped for the skill score only.
  const alphas = scored.map((c) => c.alphaPct!);
  const capped = alphas.map((a) => Math.max(-60, Math.min(60, a)));
  const hits = alphas.filter((a) => a > 0).length;
  const interval = wilsonInterval(hits, scored.length);
  const ranked = [...scored].sort((a, b) => b.alphaPct! - a.alphaPct!);
  const threeMonth = scored.map((c) => c.horizons['3M']?.alphaPct).filter((v): v is number => v !== undefined);
  const avg = mean(alphas);
  const cappedAvg = mean(capped);
  const pick = (c: RecordedCall | undefined) => (c ? { ticker: c.ticker, slug: c.companySlug, alphaPct: c.alphaPct! } : null);

  return {
    authorId,
    scoredCalls: scored.length,
    openCalls: mine.length,
    unscoredCalls: mine.length - scored.length,
    coveragePosts: posts.filter((p) => p.authorId === authorId && p.classification?.kind === 'coverage').length,
    hitRatePct: scored.length ? round1((hits / scored.length) * 100) : null,
    hitRateLowPct: interval ? Math.round(interval.low * 100) : null,
    hitRateHighPct: interval ? Math.round(interval.high * 100) : null,
    avgAlphaPct: avg === null ? null : round1(avg),
    medianAlphaPct: scored.length ? round1(median(alphas)!) : null,
    avgReturnPct: scored.length ? round1(mean(scored.map((c) => c.returnPct!))!) : null,
    skillScore: cappedAvg === null ? null : round1((cappedAvg * scored.length) / (scored.length + PRIOR_CALLS)),
    avgAlpha3MPct: threeMonth.length ? round1(mean(threeMonth)!) : null,
    best: pick(ranked[0]),
    worst: ranked.length > 1 ? pick(ranked[ranked.length - 1]) : null,
    tier: sampleTier(scored.length),
  };
}
