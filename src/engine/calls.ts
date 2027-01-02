import type {
  Call,
  CallDirection,
  Company,
  DailyBar,
  HorizonKey,
  HorizonReturn,
  Pitch,
} from '@/lib/types';
import type { AuthorWords } from '@/data/author-words';
import { placeTargets } from '@/engine/author-words';
import { extractPriceTarget } from '@/engine/call-classifier';
import { splitAdjustedOpen } from '@/engine/returns';

export const HORIZONS: { key: HorizonKey; sessions: number; label: string }[] = [
  { key: '1M', sessions: 21, label: '1 month' },
  { key: '3M', sessions: 63, label: '3 months' },
  { key: '6M', sessions: 126, label: '6 months' },
  { key: '1Y', sessions: 252, label: '1 year' },
];

/** Calls younger than this are shown but do not count toward a track record. */
export const MIN_SESSIONS_TO_SCORE = 5;

const round1 = (v: number) => Math.round(v * 10) / 10;
const round2 = (v: number) => Math.round(v * 100) / 100;

export function signed(direction: CallDirection, pct: number): number {
  return direction === 'short' ? -pct : pct;
}

export interface EntryPoint {
  index: number;
  date: string;
  price: number;
}

/**
 * First session strictly after publication. Returns null when our price history starts after the
 * post did, because the first stored bar is then an arbitrary date, not the author's entry.
 * A stock that listed after the post is fine: the benchmark history proves the window was covered.
 */
export function findEntry(
  publishedAt: string,
  bars: DailyBar[],
  benchmarkBars: DailyBar[]
): EntryPoint | null {
  if (!bars.length || !benchmarkBars.length) return null;
  const published = publishedAt.slice(0, 10);
  if (benchmarkBars[0].date > published) return null;
  const index = bars.findIndex((b) => b.date > published);
  if (index < 0) return null;
  const price = splitAdjustedOpen(bars[index]);
  return price > 0 ? { index, date: bars[index].date, price } : null;
}

function benchmarkIndexOnOrAfter(bars: DailyBar[], date: string): number {
  return bars.findIndex((b) => b.date >= date);
}

export interface Performance {
  entryDate: string;
  entryPrice: number;
  lastDate: string;
  lastPrice: number;
  sessionsOpen: number;
  returnPct: number;
  benchmarkPct: number;
  alphaPct: number;
  bestPct: number;
  worstPct: number;
  priceVsEntryPct: number;
  horizons: Partial<Record<HorizonKey, HorizonReturn>>;
}

/** Bars must be sorted by date. All returns use dividend- and split-adjusted prices. */
export function measureCall(
  publishedAt: string,
  direction: CallDirection,
  bars: DailyBar[],
  benchmarkBars: DailyBar[]
): Performance | null {
  const entry = findEntry(publishedAt, bars, benchmarkBars);
  if (!entry) return null;
  const benchStart = benchmarkIndexOnOrAfter(benchmarkBars, entry.date);
  if (benchStart < 0) return null;
  const benchEntry = splitAdjustedOpen(benchmarkBars[benchStart]);
  if (benchEntry <= 0) return null;

  const at = (barIndex: number): HorizonReturn => {
    const bar = bars[barIndex];
    let benchIndex = benchmarkIndexOnOrAfter(benchmarkBars, bar.date);
    if (benchIndex < 0) benchIndex = benchmarkBars.length - 1;
    const raw = (bar.adjClose / entry.price - 1) * 100;
    const bench = (benchmarkBars[benchIndex].adjClose / benchEntry - 1) * 100;
    return {
      returnPct: round1(signed(direction, raw)),
      benchmarkPct: round1(bench),
      alphaPct: round1(signed(direction, raw - bench)),
    };
  };

  const last = bars.length - 1;
  let best = -Infinity;
  let worst = Infinity;
  for (let i = entry.index; i <= last; i += 1) {
    const r = signed(direction, (bars[i].adjClose / entry.price - 1) * 100);
    if (r > best) best = r;
    if (r < worst) worst = r;
  }

  const horizons: Partial<Record<HorizonKey, HorizonReturn>> = {};
  for (const h of HORIZONS) {
    const i = entry.index + h.sessions - 1;
    if (i <= last) horizons[h.key] = at(i);
  }

  const now = at(last);
  return {
    entryDate: entry.date,
    entryPrice: round2(entry.price),
    lastDate: bars[last].date,
    lastPrice: round2(bars[last].adjClose),
    sessionsOpen: last - entry.index + 1,
    ...now,
    bestPct: round1(best),
    worstPct: round1(worst),
    priceVsEntryPct: round1((bars[last].adjClose / entry.price - 1) * 100),
    horizons,
  };
}

/**
 * Collapses posts into calls: one per author, company and direction, dated from the first post.
 * Without this, a five-part series on one stock would count as five wins.
 */
export function buildCalls(
  pitches: Pitch[],
  companies: Map<string, Company>,
  dailyPrices: Record<string, DailyBar[]>,
  wordsOf: (pitchId: string) => AuthorWords | undefined = () => undefined
): Call[] {
  const groups = new Map<string, Pitch[]>();
  for (const p of pitches) {
    if (p.status !== 'published' || p.classification?.kind !== 'call' || !p.classification.direction) continue;
    const key = `${p.authorSlug}-${p.companyTicker}-${p.classification.direction}`.toLowerCase();
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  }

  const calls: Call[] = [];
  for (const [id, posts] of groups) {
    posts.sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
    const first = posts[0];
    const company = companies.get(first.companyId);
    if (!company) continue;
    const direction = first.classification!.direction!;
    const bars = dailyPrices[company.ticker] ?? [];
    const bench = dailyPrices[company.benchmarkTicker] ?? dailyPrices.SPY ?? [];
    const perf = measureCall(first.publishedAt, direction, bars, bench);
    // The latest post with a target counts, so an author can change their mind.
    const targets = posts
      .map((p) => {
        const words = wordsOf(p.id);
        if (words) return words.targets ?? [];
        const text = `${p.title} ${p.supportingQuote}`;
        const low = p.targetPrice ?? extractPriceTarget(text);
        return low === null ? [] : [{ kind: 'target' as const, low, quote: '' }];
      })
      .findLast((t) => t.length > 0);
    const placed = placeTargets(targets ?? [], direction, perf?.entryPrice ?? null, perf ? bars.filter((b) => b.date >= perf.entryDate) : []);

    calls.push({
      id,
      companyId: company.id,
      companySlug: company.slug,
      companyName: company.name,
      ticker: company.ticker,
      sector: company.sector,
      sectorSlug: company.sectorSlug,
      authorId: first.authorId,
      authorSlug: first.authorSlug,
      authorFirm: first.authorFirm,
      direction,
      basis: posts.some((p) => p.classification!.basis === 'stated') ? 'stated' : 'inferred',
      headline: first.title,
      sourceUrl: first.canonicalUrl,
      isPaywalledSource: first.isPaywalledSource,
      publishedAt: first.publishedAt,
      followUpCount: posts.length - 1,
      pitchIds: posts.map((p) => p.id),
      status: !perf ? 'entry_unverified' : perf.sessionsOpen < MIN_SESSIONS_TO_SCORE ? 'too_new' : 'scored',
      entryDate: perf?.entryDate ?? null,
      entryPrice: perf?.entryPrice ?? null,
      lastDate: perf?.lastDate ?? null,
      lastPrice: perf?.lastPrice ?? null,
      sessionsOpen: perf?.sessionsOpen ?? 0,
      benchmarkTicker: company.benchmarkTicker,
      returnPct: perf?.returnPct ?? null,
      benchmarkPct: perf?.benchmarkPct ?? null,
      alphaPct: perf?.alphaPct ?? null,
      bestPct: perf?.bestPct ?? null,
      worstPct: perf?.worstPct ?? null,
      priceVsEntryPct: perf?.priceVsEntryPct ?? null,
      horizons: perf?.horizons ?? {},
      targetPrice: placed.find((t) => t.kind === 'target')?.low ?? null,
      targets: placed,
      exits: posts.map((p) => wordsOf(p.id)?.exits ?? []).findLast((x) => x.length > 0) ?? [],
      health: first.thesisHealth,
    });
  }
  return calls.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}
