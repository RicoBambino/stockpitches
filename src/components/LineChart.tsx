'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { formatDay } from '@/lib/format';
import styles from './LineChart.module.css';

export interface ChartSeries {
  label: string;
  /** A CSS color, normally var(--series-1) or var(--series-2). */
  color: string;
  values: number[];
  /** Printed next to the last value. For charts with more lines than color alone can tell apart. */
  endLabel?: string;
}

export interface ChartMarker {
  date: string;
  label: string;
  direction: 'long' | 'short';
}

type Unit = 'pct' | 'usd';

const MARGIN = { top: 14, right: 58, bottom: 26, left: 46 };

function format(value: number, unit: Unit, digits = 1) {
  if (unit === 'usd') return `$${Math.round(value).toLocaleString('en-US')}`;
  const text = value.toFixed(digits);
  return `${Number(text) > 0 ? '+' : ''}${Number(text) === 0 ? text.replace('-', '') : text}%`;
}

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let t = Math.ceil(min / step) * step; t <= max + 1e-9; t += step) ticks.push(Number(t.toFixed(6)));
  return ticks;
}

export function LineChart({
  dates,
  series,
  markers = [],
  unit = 'pct',
  baseline = 0,
  height = 280,
  sessions = false,
  label,
}: {
  dates: string[];
  series: ChartSeries[];
  markers?: ChartMarker[];
  unit?: Unit;
  /** The value where nothing was gained or lost. Drawn as a stronger line. */
  baseline?: number;
  height?: number;
  /** Counts trading days from the first point instead of showing dates. */
  sessions?: boolean;
  label: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();

  useEffect(() => {
    if (!wrap.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    observer.observe(wrap.current);
    return () => observer.disconnect();
  }, []);

  if (dates.length < 2) return null;

  const all = series.flatMap((s) => s.values).concat(baseline);
  const rawMin = Math.min(...all);
  const rawMax = Math.max(...all);
  const room = (rawMax - rawMin || 1) * 0.08;
  const min = rawMin - room;
  const max = rawMax + room;
  const PAD = series.some((s) => s.endLabel) ? { ...MARGIN, right: 112 } : MARGIN;
  const plotW = width - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (i / (dates.length - 1)) * plotW;
  const y = (v: number) => PAD.top + (1 - (v - min) / (max - min)) * plotH;
  const path = (values: number[]) => values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');

  const ticks = niceTicks(min, max);
  // Past a year, month names repeat, so each label carries its year.
  const needsYear = Date.parse(dates[dates.length - 1]) - Date.parse(dates[0]) > 365 * 86_400_000;
  const months = (sessions ? [] : dates).reduce<{ i: number; text: string }[]>((out, d, i) => {
    if (i === 0 || d.slice(0, 7) === dates[i - 1].slice(0, 7)) return out;
    const text = new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', {
      month: 'short',
      year: needsYear ? 'numeric' : undefined,
      timeZone: 'UTC',
    });
    return [...out, { i, text }];
  }, []);
  const every = Math.max(1, Math.ceil((months.length * (needsYear ? 84 : 44)) / plotW));
  const dayStep = [1, 2, 5, 7, 21, 42].find((n) => (dates.length / n) * 62 <= plotW) ?? 63;
  const labels = sessions
    ? dates.flatMap((_, i) => (i > 0 && i % dayStep === 0 ? [{ i, text: `Day ${i}` }] : []))
    : months.filter((_, k) => k % every === 0);
  const nameOf = (i: number) => (sessions ? (i ? `Day ${i}` : 'At entry') : formatDay(dates[i]));

  const markerIndex = (date: string) => {
    const i = dates.findIndex((d) => d >= date);
    return i < 0 ? dates.length - 1 : i;
  };

  // End labels sit at the line ends; nudge them apart when the lines finish close together.
  const ends = series
    .map((s) => ({ s, y: y(s.values[s.values.length - 1]) }))
    .sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k += 1) {
    if (ends[k].y - ends[k - 1].y < 15) ends[k].y = ends[k - 1].y + 15;
  }

  const locate = (clientX: number) => {
    const box = wrap.current?.getBoundingClientRect();
    if (!box) return;
    const i = Math.round(((clientX - box.left - PAD.left) / plotW) * (dates.length - 1));
    setActive(Math.max(0, Math.min(dates.length - 1, i)));
  };

  const activeMarkers = active === null ? [] : markers.filter((m) => Math.abs(markerIndex(m.date) - active) <= 1);
  const step = Math.max(1, Math.floor(dates.length / 12));
  const sampled = dates.map((_, i) => i).filter((i) => i % step === 0 || i === dates.length - 1);

  return (
    <figure className={styles.figure}>
      <ul className={styles.legend}>
        {series.map((s) => (
          <li key={s.label}>
            <span style={{ background: s.color }} aria-hidden="true" />
            {s.label}
          </li>
        ))}
      </ul>
      <div
        ref={wrap}
        className={styles.plot}
        style={{ height }}
        tabIndex={0}
        role="group"
        aria-label={`${label}. Use the left and right arrow keys to read values.`}
        aria-describedby={tableId}
        onPointerMove={(e) => locate(e.clientX)}
        onPointerDown={(e) => locate(e.clientX)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (!move) return;
          e.preventDefault();
          setActive((a) => Math.max(0, Math.min(dates.length - 1, (a ?? dates.length - 1) + move)));
        }}
      >
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} aria-hidden="true">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={styles.grid} />
              <text x={PAD.left - 10} y={y(t) + 4} className={styles.tick} textAnchor="end">
                {format(t, unit, 0)}
              </text>
            </g>
          ))}
          <line x1={PAD.left} x2={width - PAD.right} y1={y(baseline)} y2={y(baseline)} className={styles.baseline} />
          {labels.map((m) => (
            <text key={m.i} x={x(m.i)} y={height - 8} className={styles.tick} textAnchor="middle">
              {m.text}
            </text>
          ))}
          {[...series].reverse().map((s) => (
            <path key={s.label} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {markers.map((m) => {
            const i = markerIndex(m.date);
            const cy = y(series[0].values[i]);
            const up = m.direction === 'long';
            return (
              <path
                key={`${m.date}${m.label}`}
                d={up ? `M${x(i)} ${cy - 7}l7 12h-14z` : `M${x(i)} ${cy + 7}l7 -12h-14z`}
                className={up ? styles.markLong : styles.markShort}
              />
            );
          })}
          {ends.map(({ s, y: labelY }) => (
            <g key={s.label}>
              <circle cx={x(dates.length - 1)} cy={y(s.values[s.values.length - 1])} r={4} fill={s.color} className={styles.dot} />
              <text x={width - PAD.right + 9} y={labelY + 4} className={styles.end}>
                {s.endLabel && `${s.endLabel} `}
                {format(s.values[s.values.length - 1], unit)}
              </text>
            </g>
          ))}
          {active !== null && (
            <g>
              <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={height - PAD.bottom} className={styles.cross} />
              {series.map((s) => (
                <circle key={s.label} cx={x(active)} cy={y(s.values[active])} r={4} fill={s.color} className={styles.dot} />
              ))}
            </g>
          )}
        </svg>
        {active !== null && (
          <div
            role="status"
            className={styles.tip}
            style={x(active) > width / 2 ? { right: width - x(active) + 12 } : { left: x(active) + 12 }}
          >
            <div className={styles.tipDate}>{nameOf(active)}</div>
            {series.map((s) => (
              <div key={s.label} className={styles.tipRow}>
                <span style={{ background: s.color }} aria-hidden="true" />
                <strong>{format(s.values[active], unit)}</strong>
                {s.label}
              </div>
            ))}
            {activeMarkers.map((m) => (
              <div key={m.label + m.date} className={styles.tipNote}>
                {m.label}
              </div>
            ))}
          </div>
        )}
      </div>
      <details className={styles.table}>
        <summary>Show the numbers</summary>
        <table id={tableId}>
          <thead>
            <tr>
              <th scope="col">{sessions ? 'Trading day' : 'Date'}</th>
              {series.map((s) => (
                <th key={s.label} scope="col">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sampled.map((i) => (
              <tr key={dates[i]}>
                <td>{nameOf(i)}</td>
                {series.map((s) => (
                  <td key={s.label}>{format(s.values[i], unit)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
