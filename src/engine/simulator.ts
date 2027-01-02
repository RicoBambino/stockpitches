import type { Call, CallBasis, CallDirection, DailyBar } from '@/lib/types';
import { splitAdjustedOpen } from '@/engine/returns';

export const HOLD_OPTIONS = [21, 63, 126, 0] as const;
export const DIP_OPTIONS = [0, 5, 10, 20] as const;
export const STOP_OPTIONS = [0, 15, 25] as const;

/** Every rule uses only what was knowable on the day of the trade. */
export interface StrategyRules {
  direction: CallDirection | 'both';
  basis: CallBasis | 'any';
  authorSlug: string | null;
  sectorSlug: string | null;
  /** Sessions to hold; 0 means still holding. */
  holdSessions: number;
  /** Buy only after the price improves this much versus the author's entry. */
  dipPct: number;
  /** Exit at the close once down this much. */
  stopPct: number;
}

export const DEFAULT_RULES: StrategyRules = {
  direction: 'long',
  basis: 'any',
  authorSlug: null,
  sectorSlug: null,
  holdSessions: 0,
  dipPct: 0,
  stopPct: 0,
};

/** Charged on each side of every strategy trade. The benchmark pays nothing. */
export const COST_PCT_PER_SIDE = 0.1;
export const STAKE_USD = 1000;
/** How long a dip order waits before it is cancelled. */
export const DIP_WINDOW_SESSIONS = 60;

export interface SimTrade {
  callId: string;
  ticker: string;
  companySlug: string;
  companyName: string;
  authorFirm: string;
  authorSlug: string;
  direction: CallDirection;
  entryDate: string;
  exitDate: string;
  exit: 'open' | 'time' | 'stop';
  returnPct: number;
  benchmarkPct: number;
}

export interface SimResult {
  trades: SimTrade[];
  /** Calls that matched the filters but never traded (dip never came, or no verified entry). */
  skipped: number;
  summary: {
    count: number;
    investedUsd: number;
    finalUsd: number;
    benchmarkUsd: number;
    returnPct: number;
    benchmarkPct: number;
    beatPct: number;
    winRatePct: number;
    beatRatePct: number;
    medianReturnPct: number;
    worstDrawdownPct: number;
    from: string;
    to: string;
  } | null;
  /** Cumulative profit as a share of all capital committed. */
  curve: { date: string; strategyPct: number; benchmarkPct: number }[];
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const round2 = (v: number) => Math.round(v * 100) / 100;

interface Position {
  trade: SimTrade;
  bars: DailyBar[];
  entryIndex: number;
  exitIndex: number;
  entryPrice: number;
  benchEntry: number;
  sign: 1 | -1;
}

export function simulate(
  calls: Call[],
  dailyPrices: Record<string, DailyBar[]>,
  rules: StrategyRules,
  benchmark = 'SPY'
): SimResult {
  const bench = dailyPrices[benchmark] ?? [];
  const benchIndex = new Map(bench.map((b, i) => [b.date, i]));
  const matching = calls.filter(
    (c) =>
      (rules.direction === 'both' || c.direction === rules.direction) &&
      (rules.basis === 'any' || c.basis === rules.basis) &&
      (!rules.authorSlug || c.authorSlug === rules.authorSlug) &&
      (!rules.sectorSlug || c.sectorSlug === rules.sectorSlug)
  );

  const positions: Position[] = [];
  for (const call of matching) {
    if (!call.entryDate) continue;
    const bars = dailyPrices[call.ticker] ?? [];
    const first = bars.findIndex((b) => b.date === call.entryDate);
    if (first < 0) continue;
    const sign = call.direction === 'short' ? -1 : 1;
    const authorEntry = splitAdjustedOpen(bars[first]);

    let entryIndex = first;
    let entryPrice = authorEntry;
    let atOpen = true;
    if (rules.dipPct > 0) {
      const limit = authorEntry * (1 - (sign * rules.dipPct) / 100);
      entryIndex = -1;
      for (let i = first; i < Math.min(bars.length, first + DIP_WINDOW_SESSIONS); i += 1) {
        if (sign === 1 ? bars[i].adjClose <= limit : bars[i].adjClose >= limit) {
          entryIndex = i;
          break;
        }
      }
      if (entryIndex < 0) continue;
      entryPrice = bars[entryIndex].adjClose;
      atOpen = false;
    }

    const benchStart = benchIndex.get(bars[entryIndex].date);
    if (benchStart === undefined || entryPrice <= 0) continue;
    const benchEntry = atOpen ? splitAdjustedOpen(bench[benchStart]) : bench[benchStart].adjClose;

    const last = bars.length - 1;
    const timeExit = rules.holdSessions > 0 ? entryIndex + rules.holdSessions - (atOpen ? 1 : 0) : Infinity;
    let exitIndex = Math.min(last, timeExit);
    let exit: SimTrade['exit'] = timeExit <= last ? 'time' : 'open';
    if (rules.stopPct > 0) {
      for (let i = entryIndex; i <= exitIndex; i += 1) {
        if (sign * (bars[i].adjClose / entryPrice - 1) * 100 <= -rules.stopPct) {
          exitIndex = i;
          exit = 'stop';
          break;
        }
      }
    }

    const benchExit = benchIndex.get(bars[exitIndex].date) ?? bench.length - 1;
    const cost = COST_PCT_PER_SIDE * (exit === 'open' ? 1 : 2);
    positions.push({
      bars,
      entryIndex,
      exitIndex,
      entryPrice,
      benchEntry,
      sign,
      trade: {
        callId: call.id,
        ticker: call.ticker,
        companySlug: call.companySlug,
        companyName: call.companyName,
        authorFirm: call.authorFirm,
        authorSlug: call.authorSlug,
        direction: call.direction,
        entryDate: bars[entryIndex].date,
        exitDate: bars[exitIndex].date,
        exit,
        returnPct: round1(sign * (bars[exitIndex].adjClose / entryPrice - 1) * 100 - cost),
        benchmarkPct: round1((bench[benchExit].adjClose / benchEntry - 1) * 100),
      },
    });
  }

  const skipped = matching.length - positions.length;
  if (!positions.length) return { trades: [], skipped, summary: null, curve: [] };

  const from = positions.map((p) => p.trade.entryDate).sort()[0];
  const start = benchIndex.get(from) ?? 0;
  const invested = positions.length * STAKE_USD;
  const lookups = positions.map((p) => new Map(p.bars.map((b, i) => [b.date, i])));
  const lastSeen = positions.map(() => 0);

  const curve: SimResult['curve'] = [];
  let peak = 0;
  let worstDrawdown = 0;
  for (let d = start; d < bench.length; d += 1) {
    const date = bench[d].date;
    let pnl = 0;
    let benchPnl = 0;
    positions.forEach((p, k) => {
      if (date < p.trade.entryDate) return;
      const day = lookups[k].get(date);
      const at = Math.min(day ?? lastSeen[k], p.exitIndex);
      if (day !== undefined) lastSeen[k] = day;
      const closed = date >= p.trade.exitDate && p.trade.exit !== 'open';
      const cost = COST_PCT_PER_SIDE * (closed ? 2 : 1);
      pnl += p.sign * (p.bars[Math.max(at, p.entryIndex)].adjClose / p.entryPrice - 1) * 100 - cost;
      const benchDate = date > p.trade.exitDate ? p.trade.exitDate : date;
      const bi = benchIndex.get(benchDate) ?? d;
      benchPnl += (bench[bi].adjClose / p.benchEntry - 1) * 100;
    });
    const strategyPct = round2(pnl / positions.length);
    curve.push({ date, strategyPct, benchmarkPct: round2(benchPnl / positions.length) });
    peak = Math.max(peak, strategyPct);
    worstDrawdown = Math.min(worstDrawdown, ((100 + strategyPct) / (100 + peak) - 1) * 100);
  }

  const trades = positions.map((p) => p.trade).sort((a, b) => b.entryDate.localeCompare(a.entryDate));
  const returns = trades.map((t) => t.returnPct).sort((a, b) => a - b);
  const mid = returns.length >> 1;
  const final = curve[curve.length - 1];
  return {
    trades,
    skipped,
    curve,
    summary: {
      count: trades.length,
      investedUsd: invested,
      finalUsd: Math.round(invested * (1 + final.strategyPct / 100)),
      benchmarkUsd: Math.round(invested * (1 + final.benchmarkPct / 100)),
      returnPct: round1(final.strategyPct),
      benchmarkPct: round1(final.benchmarkPct),
      beatPct: round1(final.strategyPct - final.benchmarkPct),
      winRatePct: Math.round((trades.filter((t) => t.returnPct > 0).length / trades.length) * 100),
      beatRatePct: Math.round((trades.filter((t) => t.returnPct > t.benchmarkPct).length / trades.length) * 100),
      medianReturnPct: round1(returns.length % 2 ? returns[mid] : (returns[mid - 1] + returns[mid]) / 2),
      worstDrawdownPct: round1(worstDrawdown),
      from,
      to: final.date,
    },
  };
}
