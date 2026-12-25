import React from 'react';

export function Sparkline({
  data,
  width = 88,
  height = 28,
  positive = true,
}: {
  data: number[];
  width?: number;
  height?: number;
  positive?: boolean;
}) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pad = 2;

  const points = data.map((val, idx) => {
    const x = pad + (idx / (data.length - 1)) * (width - pad * 2);
    const y = height - pad - ((val - min) / range) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const stroke = positive ? '#0e6f55' : '#be123c';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      style={{ display: 'block', overflow: 'visible' }}
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points.join(' ')}
      />
    </svg>
  );
}

export interface AlignedBenchmarkPoint {
  date: string;
  stockPct: number;
  benchmarkPct: number;
}

/**
 * Renders 100% REAL aligned daily OHLCV cumulative return curves for both the stock
 * and its real benchmark (`IWM` for small caps, `SPY` for mid/large caps).
 * Zero synthetic curves or sine waves.
 */
export function BenchmarkChart({
  series,
  stockLabel,
  benchmarkLabel = 'IWM',
}: {
  series: AlignedBenchmarkPoint[];
  stockLabel: string;
  benchmarkLabel?: string;
}) {
  if (!series || series.length < 2) {
    return (
      <div style={{ padding: 20, color: 'var(--text-muted)', fontSize: 13.5 }}>
        Awaiting daily trading sessions since pitch open to render real benchmark comparison.
      </div>
    );
  }

  const allVals = [...series.map((p) => p.stockPct), ...series.map((p) => p.benchmarkPct), 0];
  const min = Math.min(...allVals) - 1.5;
  const max = Math.max(...allVals) + 1.5;
  const range = max - min || 1;

  const W = 560;
  const H = 195;
  const padX = 42;
  const padY = 18;

  const toPoints = (getter: (p: AlignedBenchmarkPoint) => number) =>
    series
      .map((pt, i) => {
        const x = padX + (i / (series.length - 1)) * (W - padX - 12);
        const y = H - padY - ((getter(pt) - min) / range) * (H - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const zeroY = H - padY - ((0 - min) / range) * (H - padY * 2);
  const firstDate = series[0].date;
  const last = series[series.length - 1];
  const alpha = Number((last.stockPct - last.benchmarkPct).toFixed(1));

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12.5 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            <span
              style={{
                width: 10,
                height: 3,
                background: last.stockPct >= 0 ? '#0e6f55' : '#be123c',
                borderRadius: 2,
                display: 'inline-block',
              }}
            />
            {stockLabel}{' '}
            <span className="mono" style={{ color: last.stockPct >= 0 ? '#0e6f55' : '#be123c' }}>
              {last.stockPct >= 0 ? '+' : ''}
              {last.stockPct.toFixed(1)}%
            </span>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#64748b' }}>
            <span
              style={{
                width: 10,
                height: 2,
                background: '#64748b',
                borderRadius: 2,
                display: 'inline-block',
              }}
            />
            {benchmarkLabel} (Real Daily){' '}
            <span className="mono">
              {last.benchmarkPct >= 0 ? '+' : ''}
              {last.benchmarkPct.toFixed(1)}%
            </span>
          </span>
        </div>
        <span className={`pill mono ${alpha >= 0 ? 'pill-emerald' : 'pill-crimson'}`}>
          {alpha >= 0 ? '+' : ''}
          {alpha.toFixed(1)}% vs. {benchmarkLabel}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label={`${stockLabel} real daily cumulative return compared to ${benchmarkLabel} since ${firstDate}`}
      >
        <line
          x1={padX}
          y1={zeroY}
          x2={W - 12}
          y2={zeroY}
          stroke="#e5e2d9"
          strokeDasharray="4 4"
        />
        <text x={4} y={zeroY + 4} fontSize="10" fill="#64748b" className="mono">
          0%
        </text>
        <text x={4} y={padY + 4} fontSize="10" fill="#64748b" className="mono">
          {max > 0 ? `+${Math.round(max)}%` : `${Math.round(max)}%`}
        </text>
        <text x={4} y={H - padY + 3} fontSize="10" fill="#64748b" className="mono">
          {Math.round(min)}%
        </text>

        <polyline
          fill="none"
          stroke="#64748b"
          strokeWidth="1.7"
          strokeDasharray="3 3"
          points={toPoints((p) => p.benchmarkPct)}
        />

        <polyline
          fill="none"
          stroke={last.stockPct >= 0 ? '#0e6f55' : '#be123c'}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={toPoints((p) => p.stockPct)}
        />
      </svg>

      <div
        className="mono"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 11,
          color: 'var(--text-muted)',
          marginTop: 6,
        }}
      >
        <span>Entry Open: {firstDate}</span>
        <span>Latest Close: {last.date} ({series.length} trading days)</span>
      </div>
    </div>
  );
}
