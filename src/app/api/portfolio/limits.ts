import { FREE_LIMITS } from '@/lib/plans';
import type { Portfolio } from '@/lib/portfolio';

type Sizes = Pick<Portfolio, 'positions' | 'theses'>;

/**
 * Free limits apply to adding, never to keeping. Someone whose Pro ended can still edit and save
 * everything they already had, as long as the list does not grow.
 */
export function freeLimitError(next: Sizes, saved: Sizes): string | null {
  if (next.positions.length > FREE_LIMITS.positions && next.positions.length > saved.positions.length) {
    return `The free plan holds ${FREE_LIMITS.positions} stocks. Pro holds more. Nothing you saved before has changed.`;
  }
  if (next.theses.length > FREE_LIMITS.theses && next.theses.length > saved.theses.length) {
    const checks = FREE_LIMITS.theses === 1 ? '1 check of your own' : `${FREE_LIMITS.theses} checks of your own`;
    return `The free plan holds ${checks}. Pro holds more. Nothing you saved before has changed.`;
  }
  return null;
}
