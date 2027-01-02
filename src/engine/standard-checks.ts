import type { CallDirection } from '@/lib/types';

/** The checks we add to every call, by side. They are ours, never something the author claimed. */
export const STANDARD_CHECKS: Record<
  string,
  Record<CallDirection, { operator: '>=' | '<='; value: number; statement: string }>
> = {
  revenue_growth_yoy_pct: {
    long: { operator: '>=', value: 3, statement: 'Revenue is growing at least 3% a year' },
    short: { operator: '<=', value: 10, statement: 'Revenue growth stays at or below 10% a year' },
  },
  operating_margin_pct: {
    long: { operator: '>=', value: 8, statement: 'Operating margin is at least 8%' },
    short: { operator: '<=', value: 10, statement: 'Operating margin stays at or below 10%' },
  },
  shares_change_yoy_pct: {
    long: { operator: '<=', value: 2.5, statement: 'Share count grows no more than 2.5% a year' },
    short: { operator: '>=', value: 0, statement: 'Share count keeps rising (dilution)' },
  },
};
