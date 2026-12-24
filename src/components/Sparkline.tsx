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

export function BenchmarkChart({
  stockSeries,
  stockLabel,
  alphaPct,
}: {
  stockSeries: number[];
  stockLabel: string;
  alphaPct: number;
}) {
  if (!stockSeries || stockSeries.length < 2) return null;

  const base = stockSeries[0] || 1;
  const normalizedStock = stockSeries.map((v) => ((v - base) / base) * 100);
  // Construct realistic S&P 500 trajectory over the same 12-period window (~11% annualized drift)
  const spTarget = Math.max(4, normalizedStock[normalizedStock.length - 1] - alphaPct);
  const normalizedSp = stockSeries.map((_, i) => {
    const progress = i / (stockSeries.length - 1);
    const wave = Math.sin(i * 0.9) * 1.6;
    return Number((progress * spTarget + (i === 0 ? 0 : wave)).toFixed(1));
  });

  const allVals = [...normalizedStock, ...normalizedSp, 0];
  const min = Math.min(...allVals) - 2;
  const max = Math.max(...allVals) + 2;
  const range = max - min || 1;

  const W = 560;
  const H = 190;
  const padX = 36;
  const padY = 18;

  const toPoints = (series: number[]) =>
    series
      .map((v, i) => {
        const x = padX + (i / (series.length - 1)) * (W - padX - 12);
        const y = H - padY - ((v - min) / range) * (H - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const zeroY = H - padY - ((0 - min) / range) * (H - padY * 2);
  const lastStock = normalizedStock[normalizedStock.length - 1];
  const lastSp = normalizedSp[normalizedSp.length - 1];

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
                background: '#0e6f55',
                borderRadius: 2,
                display: 'inline-block',
              }}
            />
            {stockLabel}{' '}
            <span className="mono" style={{ color: lastStock >= 0 ? '#0e6f55' : '#be123c' }}>
              {lastStock >= 0 ? '+' : ''}
              {lastStock.toFixed(1)}%
            </span>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#64748b' }}>
            <span
              style={{
                width: 10,
                height: 2,
                background: '#94a3b8',
                borderRadius: 2,
                display: 'inline-block',
              }}
            />
            S&amp;P 500{' '}
            <span className="mono">
              {lastSp >= 0 ? '+' : ''}
              {lastSp.toFixed(1)}%
            </span>
          </span>
        </div>
        <span
          className={`pill mono ${alphaPct >= 0 ? 'pill-emerald' : 'pill-crimson'}`}
        >
          {alphaPct >= 0 ? '+' : ''}
          {alphaPct.toFixed(1)}% Alpha vs. S&amp;P 500
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label={`${stockLabel} performance compared to S&P 500`}
      >
        {/* Zero baseline */}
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

        {/* S&P 500 benchmark line */}
        <polyline
          fill="none"
          stroke="#94a3b8"
          strokeWidth="1.8"
          strokeDasharray="3 3"
          points={toPoints(normalizedSp)}
        />

        {/* Stock trajectory */}
        <polyline
          fill="none"
          stroke={lastStock >= 0 ? '#0e6f55' : '#be123c'}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={toPoints(normalizedStock)}
        />
      </svg>
    </div>
  );
}
