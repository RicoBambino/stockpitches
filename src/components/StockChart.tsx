'use client';

import { useState } from 'react';
import { LineChart, type ChartMarker } from '@/components/LineChart';

export function StockChart({
  ticker,
  benchmark,
  ranges,
  markers,
}: {
  ticker: string;
  benchmark: string;
  ranges: { label: string; dates: string[]; stock: number[]; benchmark: number[] }[];
  markers: ChartMarker[];
}) {
  const [chosen, setChosen] = useState(0);
  const range = ranges[chosen];
  const visible = markers.filter((m) => m.date >= range.dates[0]);
  return (
    <>
      {ranges.length > 1 && (
        <div className="segmented" role="group" aria-label="Time range" style={{ marginBottom: 14 }}>
          {ranges.map((r, i) => (
            <button key={r.label} type="button" aria-pressed={i === chosen} onClick={() => setChosen(i)}>
              {r.label}
            </button>
          ))}
        </div>
      )}
      <LineChart
        label={`${ticker} compared with ${benchmark}, percent change`}
        dates={range.dates}
        series={[
          { label: ticker, color: 'var(--series-1)', values: range.stock },
          { label: benchmark, color: 'var(--series-2)', values: range.benchmark },
        ]}
        markers={visible}
        height={300}
      />
      {visible.length > 0 && (
        <p className="muted small" style={{ margin: '8px 0 0' }}>
          Triangles mark the first market open after each call. Point up for long, down for short.
        </p>
      )}
    </>
  );
}
