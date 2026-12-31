import type { ScreenMatch } from '@/lib/inbox';
import type { CoverageCard, SavedScreen } from '@/lib/portfolio';

/**
 * One description per filter. The page, the address bar, saved screens and the alert email all read
 * from this list, so adding a filter is one entry here.
 */
interface NumberField {
  kind: 'number';
  label: string;
  /** Printed after the number, or before it for money. */
  unit: '%' | 'x' | '$B' | '';
  value: (c: CoverageCard) => number | null;
  start: { operator: 'gte' | 'lte'; value: number };
}
interface ChoiceField {
  kind: 'choice';
  label: string;
  options: Record<string, { label: string; test: (c: CoverageCard) => boolean }>;
}

const has = (c: CoverageCard, side: 'long' | 'short') => c.calls.some((k) => k.direction === side);

/** How the price has moved since the newest long pitch with a verified entry. */
export function sinceNewestLong(c: CoverageCard): number | null {
  const newest = c.calls.find((k) => k.direction === 'long' && k.entryPrice);
  return newest && c.currentPrice > 0 ? Math.round((c.currentPrice / newest.entryPrice! - 1) * 1000) / 10 : null;
}

export const SCREEN_FIELDS = {
  side: {
    kind: 'choice',
    label: 'What people say',
    options: {
      long: { label: 'Someone pitched it', test: (c) => has(c, 'long') },
      short: { label: 'Someone is short', test: (c) => has(c, 'short') },
      split: { label: 'People disagree', test: (c) => has(c, 'long') && has(c, 'short') },
      several: { label: 'More than one author', test: (c) => new Set(c.calls.map((k) => k.authorSlug)).size > 1 },
    },
  },
  checks: {
    kind: 'choice',
    label: 'SEC checks',
    options: {
      pass: {
        label: 'All pass',
        test: (c) => c.calls.length > 0 && c.calls.every((k) => k.health === 'intact' || k.health === 'played_out'),
      },
      mixed: { label: 'Mixed', test: (c) => c.calls.some((k) => k.health === 'under_pressure') },
      fail: { label: 'Failing', test: (c) => c.calls.some((k) => k.health === 'broken') },
    },
  },
  insiders: {
    kind: 'choice',
    label: 'Insiders',
    options: {
      bought: { label: 'Bought in the last 180 days', test: (c) => c.insiderBuyers > 0 },
      several: { label: 'Two or more bought', test: (c) => c.insiderBuyers > 1 },
    },
  },
  signal: { kind: 'number', label: 'Signal', unit: '', value: (c) => c.signal, start: { operator: 'gte', value: 60 } },
  since: {
    kind: 'number',
    label: 'Price since the newest pitch',
    unit: '%',
    value: sinceNewestLong,
    start: { operator: 'lte', value: -10 },
  },
  growth: { kind: 'number', label: 'Revenue growth', unit: '%', value: (c) => c.revenueGrowthYoyPct, start: { operator: 'gte', value: 10 } },
  margin: { kind: 'number', label: 'Operating margin', unit: '%', value: (c) => c.operatingMarginPct, start: { operator: 'gte', value: 15 } },
  fcf: { kind: 'number', label: 'Free cash flow yield', unit: '%', value: (c) => c.fcfYieldPct, start: { operator: 'gte', value: 5 } },
  roic: { kind: 'number', label: 'Return on capital', unit: '%', value: (c) => c.roicPct, start: { operator: 'gte', value: 12 } },
  pe: { kind: 'number', label: 'Price to earnings', unit: 'x', value: (c) => c.peRatio, start: { operator: 'lte', value: 20 } },
  ev: { kind: 'number', label: 'EV to EBITDA', unit: 'x', value: (c) => c.evEbitda, start: { operator: 'lte', value: 12 } },
  debt: { kind: 'number', label: 'Net debt to EBITDA', unit: 'x', value: (c) => c.netDebtEbitda, start: { operator: 'lte', value: 2 } },
  size: {
    kind: 'number',
    label: 'Market value',
    unit: '$B',
    value: (c) => (c.marketCapUsdM > 1 ? c.marketCapUsdM / 1000 : null),
    start: { operator: 'lte', value: 5 },
  },
} as const satisfies Record<string, NumberField | ChoiceField>;

export type FieldKey = keyof typeof SCREEN_FIELDS;
export const FIELD_KEYS = Object.keys(SCREEN_FIELDS) as FieldKey[];
export const fieldOf = (key: FieldKey): NumberField | ChoiceField => SCREEN_FIELDS[key];

export type ScreenFilter =
  | { field: FieldKey; operator: 'gte' | 'lte'; value: number }
  | { field: FieldKey; choice: string }
  | { field: 'sector'; choice: string };

export const formatField = (key: FieldKey, value: number): string => {
  const field = fieldOf(key);
  const unit = field.kind === 'number' ? field.unit : '';
  return unit === '$B' ? `$${value}B` : `${value}${unit}`;
};

export function describeFilter(f: ScreenFilter, sectors: ReadonlyMap<string, string> = new Map()): string {
  if (f.field === 'sector') return sectors.get(f.choice) ?? f.choice;
  const field = fieldOf(f.field);
  if ('choice' in f) return field.kind === 'choice' ? `${field.label}: ${field.options[f.choice]?.label.toLowerCase()}` : field.label;
  return `${field.label} ${f.operator === 'gte' ? 'at least' : 'at most'} ${formatField(f.field, f.value)}`;
}

/** Anything unreadable is dropped, so an old or edited link still opens. */
export function parseScreen(query: string): ScreenFilter[] {
  const params = new URLSearchParams(query);
  const filters: ScreenFilter[] = [];
  const sector = params.get('sector');
  if (sector && /^[a-z0-9-]{1,60}$/.test(sector)) filters.push({ field: 'sector', choice: sector });
  for (const key of FIELD_KEYS) {
    const raw = params.get(key);
    if (!raw) continue;
    const field = fieldOf(key);
    if (field.kind === 'choice') {
      if (Object.hasOwn(field.options, raw)) filters.push({ field: key, choice: raw });
      continue;
    }
    const match = /^(gte|lte):(-?\d{1,7}(?:\.\d{1,3})?)$/.exec(raw);
    if (match) filters.push({ field: key, operator: match[1] as 'gte' | 'lte', value: Number(match[2]) });
  }
  return filters;
}

export function screenQuery(filters: ScreenFilter[]): string {
  const params = new URLSearchParams();
  for (const f of filters) params.set(f.field, 'choice' in f ? f.choice : `${f.operator}:${f.value}`);
  return params.toString().replace(/%3A/g, ':');
}

/** A stock without the figure never matches: missing data is not a pass. */
export function matchesFilter(card: CoverageCard, f: ScreenFilter): boolean {
  if (f.field === 'sector') return card.sectorSlug === f.choice;
  const field = fieldOf(f.field);
  if (field.kind === 'choice') return 'choice' in f && Boolean(field.options[f.choice]?.test(card));
  const value = field.value(card);
  if (value === null || !('operator' in f)) return false;
  return f.operator === 'gte' ? value >= f.value : value <= f.value;
}

export function runScreen<T extends CoverageCard>(cards: T[], filters: ScreenFilter[]): T[] {
  return cards.filter((c) => filters.every((f) => matchesFilter(c, f)));
}

export const READY_SCREENS: { name: string; query: string }[] = [
  { name: 'Cheaper than the pitch, checks pass', query: 'side=long&checks=pass&since=lte:-10' },
  { name: 'Pitched, and insiders bought', query: 'side=long&insiders=bought' },
  { name: 'Growing, under 25 times earnings', query: 'growth=gte:15&pe=lte:25' },
  { name: 'High cash yield, low debt', query: 'fcf=gte:6&debt=lte:2' },
  { name: 'Short case and failing checks', query: 'side=short&checks=fail' },
];

/** Stocks in each saved screen that were not there when the reader last looked. */
export function newScreenMatches(screens: SavedScreen[], cards: CoverageCard[]): ScreenMatch[] {
  return screens.flatMap((s) => {
    const filters = parseScreen(s.query);
    if (!filters.length) return [];
    const known = new Set(s.known);
    return runScreen(cards, filters)
      .filter((c) => !known.has(c.ticker))
      .map((c) => ({ screenId: s.id, screenName: s.name, ticker: c.ticker, companySlug: c.slug, companyName: c.name }));
  });
}
