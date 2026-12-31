import { FREE_LIMITS, LIMITED_LISTS, type LimitedList } from '@/lib/plans';
import type { Portfolio } from '@/lib/portfolio';

type Sizes = Pick<Portfolio, LimitedList>;

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

const HOLDS: Record<LimitedList, string> = {
  positions: count(FREE_LIMITS.positions, 'stock', 'stocks'),
  theses: count(FREE_LIMITS.theses, 'check of your own', 'checks of your own'),
  priceAlerts: count(FREE_LIMITS.priceAlerts, 'price alert', 'price alerts'),
  calls: count(FREE_LIMITS.calls, 'call of your own', 'calls of your own'),
  screens: count(FREE_LIMITS.screens, 'saved screen', 'saved screens'),
  notes: count(FREE_LIMITS.notes, 'journal note', 'journal notes'),
  cases: count(FREE_LIMITS.cases, 'case you follow', 'cases you follow'),
};

/**
 * Free limits apply to adding, never to keeping. Someone whose Pro ended can still edit and save
 * everything they already had, as long as the list does not grow.
 */
export function freeLimitError(next: Sizes, saved: Sizes): string | null {
  const over = LIMITED_LISTS.find((k) => next[k].length > FREE_LIMITS[k] && next[k].length > saved[k].length);
  return over ? `The free plan holds ${HOLDS[over]}. Pro holds more. Nothing you saved before has changed.` : null;
}
