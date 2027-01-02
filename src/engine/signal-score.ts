import type {
  Call,
  Company,
  InsiderTrade,
  SignalBreakdown,
  SignalPillar,
  ThesisClaim,
  TrackRecord,
} from '@/lib/types';

const clamp = (v: number, min = 0, max = 100) => Math.max(min, Math.min(max, v));

const DAY_MS = 86_400_000;
export const INSIDER_WINDOW_DAYS = 180;
/** Below this share of evidence we publish "not rated" instead of a number. */
export const MIN_COVERAGE_PCT = 50;

export interface InsiderSummary {
  buyers: number;
  sellers: number;
  buyUsd: number;
  sellUsd: number;
  latestBuyDate: string | null;
}

export function summarizeInsiders(
  trades: InsiderTrade[],
  asOf: string,
  windowDays = INSIDER_WINDOW_DAYS
): InsiderSummary {
  const from = new Date(Date.parse(asOf) - windowDays * DAY_MS).toISOString().slice(0, 10);
  const recent = trades.filter((t) => t.transactionDate >= from);
  const buys = recent.filter((t) => t.transactionType === 'buy');
  const sells = recent.filter((t) => t.transactionType === 'sell');
  return {
    buyers: new Set(buys.map((t) => t.insiderName)).size,
    sellers: new Set(sells.map((t) => t.insiderName)).size,
    buyUsd: buys.reduce((s, t) => s + t.valueUsd, 0),
    sellUsd: sells.reduce((s, t) => s + t.valueUsd, 0),
    latestBuyDate: buys.map((t) => t.transactionDate).sort().pop() ?? null,
  };
}

/**
 * How much independent evidence lines up behind the calls on a stock. It measures agreement between
 * sources, is not a forecast, and deliberately does not reward a stock for having already gone up.
 */
export function computeSignal(params: {
  company: Company;
  calls: Call[];
  claims: ThesisClaim[];
  records: Map<string, TrackRecord>;
  asOf: string;
}): SignalBreakdown {
  const { company, calls, claims, records, asOf } = params;
  const longs = calls.filter((c) => c.direction === 'long');
  const shorts = calls.filter((c) => c.direction === 'short');
  if (!calls.length) return { score: null, coveragePct: 0, direction: null, pillars: [] };

  const direction = longs.length && shorts.length ? 'mixed' : shorts.length ? 'short' : 'long';
  const side = shorts.length > longs.length ? 'short' : 'long';
  const lead = side === 'short' ? shorts : longs;
  const against = side === 'short' ? longs : shorts;

  // One author cannot agree with anybody, so a lone call is neutral here.
  const authorsFor = new Set(lead.map((c) => c.authorId)).size;
  const authorsAgainst = new Set(against.map((c) => c.authorId)).size;
  const agreement = clamp(50 + (authorsFor - authorsAgainst - 1) * 18);

  const ranked = lead
    .map((c) => records.get(c.authorId))
    .filter((r): r is TrackRecord => !!r && r.tier !== 'insufficient' && r.skillScore !== null);
  const callerScore = ranked.length
    ? clamp(50 + (ranked.reduce((s, r) => s + r.skillScore!, 0) / ranked.length) * 2.5)
    : null;

  const graded = claims.filter((c) => c.status !== 'unresolved');
  const passing = graded.filter((c) => c.status === 'on_track' || c.status === 'achieved').length;
  const watching = graded.filter((c) => c.status === 'watch').length;
  const fundamentals = graded.length >= 2 ? clamp(((passing + watching * 0.5) / graded.length) * 100) : null;

  const ins = summarizeInsiders(company.insiderTrades ?? [], asOf);
  const hasInsider = ins.buyers + ins.sellers > 0;
  // Buying is informative; selling mostly reflects pay and taxes, so it moves the score far less.
  const bullishInsider = clamp(
    50 + Math.min(ins.buyers, 4) * 12 + (ins.buyUsd >= 250_000 ? 10 : 0) - Math.min(ins.sellers, 4) * 4
  );
  const insiderScore = hasInsider ? (side === 'short' ? 100 - bullishInsider : bullishInsider) : null;

  const moves = lead.map((c) => c.priceVsEntryPct).filter((v): v is number => v !== null);
  const avgMove = moves.length ? moves.reduce((s, v) => s + v, 0) / moves.length : null;
  const adverse = avgMove === null ? null : side === 'short' ? avgMove : -avgMove;
  // Peaks when the price is modestly better than the author's entry; a 50% collapse is a warning.
  const entryScore =
    adverse === null ? null : adverse >= 0 ? clamp(70 + adverse - Math.max(0, adverse - 25) * 2.5) : clamp(70 + adverse);

  const pillars: SignalPillar[] = [
    {
      key: 'agreement',
      label: 'Independent agreement',
      weight: 25,
      score: agreement,
      detail: `${authorsFor} ${authorsFor === 1 ? 'author' : 'authors'} ${side}, ${authorsAgainst || 'none'} against`,
    },
    {
      key: 'callers',
      label: 'Caller track record',
      weight: 20,
      score: callerScore,
      detail: ranked.length
        ? `${ranked.length} of ${lead.length} ${lead.length === 1 ? 'caller has' : 'callers have'} enough scored calls to judge`
        : 'No caller here has enough scored calls yet',
    },
    {
      key: 'fundamentals',
      label: 'Fundamental checks',
      weight: 25,
      score: fundamentals,
      detail: graded.length ? `${passing} of ${graded.length} checks passing in the latest filings` : 'No gradeable filing data',
    },
    {
      key: 'insiders',
      label: 'Insider activity',
      weight: 15,
      score: insiderScore,
      detail: hasInsider
        ? `${ins.buyers} buying, ${ins.sellers} selling on the open market in 6 months`
        : 'No open-market insider trades in 6 months',
    },
    {
      key: 'entry',
      label: 'Price versus entry',
      weight: 15,
      score: entryScore,
      detail:
        avgMove === null
          ? 'No verified entry price'
          : `${avgMove >= 0 ? 'Up' : 'Down'} ${Math.abs(avgMove).toFixed(0)}% since the ${lead.length === 1 ? 'call' : 'average call'}`,
    },
  ];

  const known = pillars.filter((p) => p.score !== null);
  const weight = known.reduce((s, p) => s + p.weight, 0);
  const raw = weight ? known.reduce((s, p) => s + p.score! * p.weight, 0) / weight : 0;
  // Thin evidence is pulled toward the middle so a lone fresh call cannot top the table.
  const shrunk = 50 + (raw - 50) * (weight / 100);
  return {
    score: weight >= MIN_COVERAGE_PCT ? Math.round(shrunk) : null,
    coveragePct: weight,
    direction,
    pillars: pillars.map((p) => ({ ...p, score: p.score === null ? null : Math.round(p.score) })),
  };
}
