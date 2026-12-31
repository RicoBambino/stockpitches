import { measureCall, MIN_SESSIONS_TO_SCORE } from '@/engine/calls';
import type { OwnCall } from '@/lib/portfolio';
import type { DailyBar } from '@/lib/types';

/** Results only. The prices behind them stay on the server. */
export interface OwnCallResult {
  id: string;
  /** `waiting`: the next market open has not happened yet. `no_prices`: we do not track the stock that far back. */
  status: 'waiting' | 'too_new' | 'scored' | 'no_prices';
  entryDate: string | null;
  lastDate: string | null;
  sessions: number;
  returnPct: number | null;
  benchmarkPct: number | null;
  alphaPct: number | null;
  benchmark: string;
}

/** A call written down more than this many days after the fact is marked as added later. */
const ON_TIME_DAYS = 3;

export const loggedLate = (call: Pick<OwnCall, 'openedOn' | 'createdAt'>) =>
  Date.parse(call.createdAt.slice(0, 10)) - Date.parse(call.openedOn) > ON_TIME_DAYS * 86_400_000;

/** The same rule as for authors: in at the first open after the call, measured against the same index. */
export function scoreOwnCall(
  call: OwnCall,
  benchmark: string,
  dailyPrices: Record<string, DailyBar[]>
): OwnCallResult {
  const none = { entryDate: null, lastDate: null, sessions: 0, returnPct: null, benchmarkPct: null, alphaPct: null };
  const until = (bars: DailyBar[]) => (call.closedOn ? bars.filter((b) => b.date <= call.closedOn!) : bars);
  const bars = dailyPrices[call.ticker] ?? [];
  const index = dailyPrices[benchmark] ?? [];
  if (!bars.length || !index.length || index[0].date > call.openedOn) {
    return { id: call.id, status: 'no_prices', benchmark, ...none };
  }
  const result = measureCall(call.openedOn, call.direction, until(bars), until(index));
  if (!result) return { id: call.id, status: 'waiting', benchmark, ...none };
  return {
    id: call.id,
    status: result.sessionsOpen < MIN_SESSIONS_TO_SCORE ? 'too_new' : 'scored',
    benchmark,
    entryDate: result.entryDate,
    lastDate: result.lastDate,
    sessions: result.sessionsOpen,
    returnPct: result.returnPct,
    benchmarkPct: result.benchmarkPct,
    alphaPct: result.alphaPct,
  };
}
