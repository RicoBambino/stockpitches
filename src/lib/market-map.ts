import type { CoverageCard } from '@/lib/portfolio';

export type MapMetric = 'call' | 'day' | 'month' | 'half' | 'signal';
export type MapSide = 'all' | 'long' | 'short';

export interface MapTile {
  ticker: string;
  slug: string;
  name: string;
  sector: string;
  sectorSlug: string;
  long: boolean;
  short: boolean;
  values: Record<MapMetric, number | null>;
}

/** `edges` split the values into five steps, from well behind to well ahead. */
export const MAP_METRICS: Record<
  MapMetric,
  { label: string; about: string; unit: '%' | ''; edges: [number, number, number, number] }
> = {
  call: {
    label: 'Newest call',
    about: 'How the newest call on each stock has done against its index',
    unit: '%',
    edges: [-10, -2, 2, 10],
  },
  day: { label: '1 day', about: 'Change in price on the last trading day', unit: '%', edges: [-3, -0.5, 0.5, 3] },
  month: { label: '1 month', about: 'Change in price over 21 trading days', unit: '%', edges: [-10, -2, 2, 10] },
  half: { label: '6 months', about: 'Change in price over 126 trading days', unit: '%', edges: [-25, -5, 5, 25] },
  signal: { label: 'Signal', about: 'Our score from 0 to 100, where 50 is neutral', unit: '', edges: [40, 48, 52, 60] },
};

/** 1 is well behind, 3 is about level, 5 is well ahead. */
export function stepOf(metric: MapMetric, value: number): 1 | 2 | 3 | 4 | 5 {
  const [a, b, c, d] = MAP_METRICS[metric].edges;
  if (value <= a) return 1;
  if (value < b) return 2;
  if (value <= c) return 3;
  return value < d ? 4 : 5;
}

export function toMapTile(card: CoverageCard, change: (sessions: number) => number | null): MapTile {
  return {
    ticker: card.ticker,
    slug: card.slug,
    name: card.name,
    sector: card.sector,
    sectorSlug: card.sectorSlug,
    long: card.calls.some((c) => c.direction === 'long'),
    short: card.calls.some((c) => c.direction === 'short'),
    values: {
      call: card.calls.find((c) => c.alphaPct !== null)?.alphaPct ?? null,
      day: card.currentPrice > 0 ? card.priceChange1dPct : null,
      month: change(21),
      half: change(126),
      signal: card.signal === null ? null : Math.round(card.signal),
    },
  };
}

export interface MapSector {
  slug: string;
  name: string;
  tiles: MapTile[];
  /** The middle value, which one runaway stock cannot move. */
  middle: number | null;
}

/** Sectors with the most stocks first, and inside each the highest value first. Unknown values go last. */
export function mapSectors(tiles: MapTile[], metric: MapMetric, side: MapSide): MapSector[] {
  const sectors = new Map<string, MapSector>();
  for (const t of tiles) {
    if (side !== 'all' && !t[side]) continue;
    const s = sectors.get(t.sectorSlug) ?? { slug: t.sectorSlug, name: t.sector, tiles: [], middle: null };
    s.tiles.push(t);
    sectors.set(t.sectorSlug, s);
  }
  for (const s of sectors.values()) {
    s.tiles.sort((a, b) => (b.values[metric] ?? -Infinity) - (a.values[metric] ?? -Infinity) || a.ticker.localeCompare(b.ticker));
    const known = s.tiles.map((t) => t.values[metric]).filter((v): v is number => v !== null);
    const mid = known.length >> 1;
    s.middle = known.length ? (known.length % 2 ? known[mid] : (known[mid - 1] + known[mid]) / 2) : null;
  }
  return [...sectors.values()].sort((a, b) => b.tiles.length - a.tiles.length || a.name.localeCompare(b.name));
}
