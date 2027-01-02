'use client';

import Link from 'next/link';
import { useAddress } from '@/lib/address';
import { MAP_METRICS, mapSectors, stepOf, type MapMetric, type MapSide, type MapTile } from '@/lib/market-map';
import styles from './MarketMap.module.css';

const SIDES: Record<MapSide, string> = { all: 'Every stock', long: 'Pitched', short: 'Shorted' };
const STEPS = [1, 2, 3, 4, 5] as const;

const show = (metric: MapMetric, v: number) => {
  if (!MAP_METRICS[metric].unit) return String(Math.round(v));
  const digits = Math.abs(v) < 10 ? 1 : 0;
  const text = v.toFixed(digits);
  return `${Number(text) > 0 ? '+' : ''}${Number(text) === 0 ? '0' : text}%`;
};

function Legend({ metric }: { metric: MapMetric }) {
  const { edges, unit } = MAP_METRICS[metric];
  const sign = (v: number) => (unit && v > 0 ? `+${v}${unit}` : `${v}${unit}`);
  const text = [`${sign(edges[0])} or less`, '', `${sign(edges[1])} to ${sign(edges[2])}`, '', `${sign(edges[3])} or more`];
  return (
    <ul className={styles.legend} aria-label="Colors">
      {STEPS.map((step, i) => (
        <li key={step}>
          <i data-step={step} aria-hidden="true" />
          {text[i] || <span className="visually-hidden">in between</span>}
        </li>
      ))}
    </ul>
  );
}

export function MarketMap({ tiles }: { tiles: MapTile[] }) {
  const [address, setAddress] = useAddress();
  const by = address.get('by') ?? 'call';
  const metric: MapMetric = Object.hasOwn(MAP_METRICS, by) ? (by as MapMetric) : 'call';
  const of = address.get('side') ?? 'all';
  const side: MapSide = Object.hasOwn(SIDES, of) ? (of as MapSide) : 'all';
  const sectors = mapSectors(tiles, metric, side);

  const open = (nextMetric: MapMetric, nextSide: MapSide) =>
    setAddress([nextMetric !== 'call' && `by=${nextMetric}`, nextSide !== 'all' && `side=${nextSide}`].filter(Boolean).join('&'));

  return (
    <>
      <div className={styles.controls}>
        <div className="segmented" role="group" aria-label="Color by">
          {(Object.keys(MAP_METRICS) as MapMetric[]).map((m) => (
            <button key={m} type="button" aria-pressed={m === metric} onClick={() => open(m, side)}>
              {MAP_METRICS[m].label}
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Stocks">
          {(Object.keys(SIDES) as MapSide[]).map((s) => (
            <button key={s} type="button" aria-pressed={s === side} onClick={() => open(metric, s)}>
              {SIDES[s]}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.key}>
        <p role="status">{MAP_METRICS[metric].about}.</p>
        <Legend metric={metric} />
      </div>
      <div className={styles.map}>
        {sectors.map((s) => (
          <section key={s.slug} aria-labelledby={`map-${s.slug}`}>
            <header>
              <h2 id={`map-${s.slug}`}>
                <Link href={`/sectors/${s.slug}`}>{s.name}</Link>
              </h2>
              <p>
                {s.tiles.length} {s.tiles.length === 1 ? 'stock' : 'stocks'}
                {s.middle !== null && (
                  <>
                    , middle <span className="mono">{show(metric, s.middle)}</span>
                  </>
                )}
              </p>
            </header>
            <ul>
              {s.tiles.map((t) => {
                const value = t.values[metric];
                return (
                  <li key={t.ticker}>
                    <Link href={`/stocks/${t.slug}`} data-step={value === null ? undefined : stepOf(metric, value)}>
                      <strong>{t.ticker}</strong>
                      <span className={styles.name}>{t.name}</span>
                      <span className={styles.value}>{value === null ? (metric === 'call' ? 'not scored' : 'no data') : show(metric, value)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
