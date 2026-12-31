/** What a company looks like today, in the figures the calculator needs. */
export interface ValuationBase {
  ticker: string;
  slug: string;
  name: string;
  price: number;
  marketCapUsdM: number;
  /** Over the last twelve months. */
  revenueUsdM: number;
  growthPct: number | null;
  netMarginPct: number | null;
  /** The margin to start from, and where it came from. */
  startMarginPct: number;
  marginFrom: 'filed' | 'operating' | 'assumed';
  /** Lenders and property companies, where revenue growth is the wrong question. */
  financial: boolean;
  shareChangePct: number | null;
  peRatio: number | null;
}

/** What the reader believes. Percentages are per year, except the margin, which is at the end. */
export interface Assumptions {
  growth: number;
  margin: number;
  multiple: number;
  years: number;
  /** Yearly change in the number of shares. */
  dilution: number;
  /** The yearly return the reader wants. */
  want: number;
}

export const RANGES: Record<keyof Assumptions, { min: number; max: number; step: number }> = {
  growth: { min: -20, max: 60, step: 0.5 },
  margin: { min: 1, max: 60, step: 0.5 },
  multiple: { min: 4, max: 60, step: 1 },
  years: { min: 1, max: 10, step: 1 },
  dilution: { min: -10, max: 20, step: 0.5 },
  want: { min: 0, max: 30, step: 1 },
};

/** Every stock starts from the same closing multiple and target, so the answers can be compared. */
export const START_MULTIPLE = 18;
export const START_YEARS = 5;
export const START_WANT = 10;

export const round1 = (v: number) => Math.round(v * 10) / 10;
export const clamp = (key: keyof Assumptions, v: number) => Math.min(RANGES[key].max, Math.max(RANGES[key].min, v));
const toStep = (key: keyof Assumptions, v: number) => clamp(key, Math.round(v / RANGES[key].step) * RANGES[key].step);

/** A starting point the reader can argue with: last year's growth, today's margin, one shared multiple. */
export function startingPoint(base: ValuationBase): Assumptions {
  return {
    growth: toStep('growth', Math.min(30, Math.max(-10, base.growthPct ?? 5))),
    margin: toStep('margin', base.startMarginPct),
    multiple: START_MULTIPLE,
    years: START_YEARS,
    // A merger can multiply the share count in one year, which nobody should project forward.
    dilution: base.shareChangePct !== null && Math.abs(base.shareChangePct) <= 10 ? toStep('dilution', base.shareChangePct) : 0,
    want: START_WANT,
  };
}

const grown = (pct: number, years: number) => (1 + pct / 100) ** years;

export interface Projection {
  revenueUsdM: number;
  profitUsdM: number;
  price: number;
  /** Compound yearly return from today's price, without dividends. */
  yearlyPct: number;
}

/**
 * Revenue grows, a share of it becomes profit, and the market pays a multiple of that profit. Price per
 * share moves with the value of the whole company divided by the change in shares.
 */
export function project(base: ValuationBase, a: Assumptions): Projection {
  const revenueUsdM = base.revenueUsdM * grown(a.growth, a.years);
  const profitUsdM = (revenueUsdM * a.margin) / 100;
  const price = (base.price * profitUsdM * a.multiple) / (base.marketCapUsdM * grown(a.dilution, a.years));
  return { revenueUsdM, profitUsdM, price, yearlyPct: round1(((price / base.price) ** (1 / a.years) - 1) * 100) };
}

/** The yearly revenue growth that turns today's price into the wanted return, everything else as assumed. */
export function growthNeeded(base: ValuationBase, a: Omit<Assumptions, 'growth'>): number {
  const valueNeeded = base.marketCapUsdM * grown(a.want, a.years) * grown(a.dilution, a.years);
  const valueToday = (base.revenueUsdM * a.margin * a.multiple) / 100;
  return round1(((valueNeeded / valueToday) ** (1 / a.years) - 1) * 100);
}

const KEYS = { growth: 'g', margin: 'm', multiple: 'x', years: 'y', dilution: 'd', want: 'r' } as const;

/** Reads the address. Anything missing or out of range falls back to the starting point. */
export function parseAssumptions(params: URLSearchParams, start: Assumptions): Assumptions {
  const out = { ...start };
  for (const key of Object.keys(KEYS) as (keyof Assumptions)[]) {
    const text = params.get(KEYS[key]);
    const v = Number(text);
    if (text !== null && text !== '' && Number.isFinite(v)) out[key] = clamp(key, v);
  }
  return out;
}

/** Only what the reader changed, so a plain link keeps following new filings. */
export function assumptionsQuery(slug: string, a: Assumptions, start: Assumptions): string {
  const params = new URLSearchParams({ stock: slug });
  for (const key of Object.keys(KEYS) as (keyof Assumptions)[]) {
    if (a[key] !== start[key]) params.set(KEYS[key], String(a[key]));
  }
  return params.toString();
}

export interface PricedIn {
  ticker: string;
  slug: string;
  name: string;
  neededPct: number;
  growthPct: number;
  marginPct: number;
}

/**
 * Companies with a normal profit to project. A loss, a one-off gain or a margin above 40% says little
 * about the years ahead.
 */
export function pricedIn(bases: ValuationBase[]): PricedIn[] {
  return bases
    .filter(
      (b) => b.growthPct !== null && b.marginFrom === 'filed' && b.startMarginPct >= 2 && b.startMarginPct <= 40 && !b.financial
    )
    .map((b) => ({
      ticker: b.ticker,
      slug: b.slug,
      name: b.name,
      neededPct: growthNeeded(b, startingPoint(b)),
      growthPct: b.growthPct!,
      marginPct: b.startMarginPct,
    }))
    .sort((a, b) => b.growthPct - b.neededPct - (a.growthPct - a.neededPct));
}
