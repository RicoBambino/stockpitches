import type { CoverageCard } from '@/lib/portfolio';

export const MAX_COMPARED = 4;

/** Reads "tpb,snda" and keeps the stocks we cover, in order and without repeats. */
export function parseCompared(text: string | null, cards: Pick<CoverageCard, 'ticker' | 'slug'>[]): string[] {
  const wanted = (text ?? '').split(',').map((t) => t.trim().toLowerCase());
  const found = wanted
    .map((w) => cards.find((c) => c.ticker.toLowerCase() === w || c.slug === w)?.ticker)
    .filter((t): t is string => t !== undefined);
  return [...new Set(found)].slice(0, MAX_COMPARED);
}

/** Which figure in a row is the strongest, or null when that is a tie or a matter of taste. */
export function strongest(values: (number | null)[], better: 'high' | 'low' | null): number | null {
  if (!better) return null;
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return null;
  const best = better === 'high' ? Math.max(...known) : Math.min(...known);
  return known.filter((v) => v === best).length === 1 ? values.indexOf(best) : null;
}
