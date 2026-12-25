'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { DailyBar } from '@/lib/types';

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

type TimeframeKey = 'PITCH' | '1D' | '5D' | '1M' | '3M' | '6M' | 'YTD' | '1Y';
type ChartMode = 'percent' | 'price';

const PRESET_BENCHMARKS: { ticker: string; label: string; color: string }[] = [
  { ticker: 'IWM', label: 'Russell 2000', color: '#2563eb' },
  { ticker: 'SPY', label: 'S&P 500', color: '#7c3aed' },
  { ticker: 'QQQ', label: 'Nasdaq-100', color: '#d97706' },
  { ticker: 'DIA', label: 'Dow 30', color: '#0891b2' },
  { ticker: 'VTI', label: 'Total US', color: '#db2777' },
  { ticker: 'EWC', label: 'Canada', color: '#ea580c' },
];

const CUSTOM_COLORS = ['#0f766e', '#4f46e5', '#b45309', '#9333ea', '#0369a1'];

function computeNiceTicks(minVal: number, maxVal: number, targetCount = 5): number[] {
  const span = maxVal - minVal || 1;
  const rawStep = span / Math.max(2, targetCount - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  let step = mag;
  if (norm > 5) step = 10 * mag;
  else if (norm > 2.5) step = 5 * mag;
  else if (norm > 1.5) step = 2 * mag;

  const start = Math.floor(minVal / step) * step;
  const end = Math.ceil(maxVal / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step * 0.001; v += step) {
    ticks.push(Number(v.toFixed(2)));
  }
  return ticks.length >= 2 ? ticks : [minVal, maxVal];
}

function formatAxisDate(dateStr: string, isIntraday: boolean): string {
  if (isIntraday && dateStr.includes(' ')) {
    return dateStr.slice(11, 16); // HH:MM
  }
  const d = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function splitAdjOpen(bar: DailyBar): number {
  if (!bar.close || bar.close <= 0) return bar.open;
  return bar.open * (bar.adjClose / bar.close);
}

/**
 * Interactive Mobbin-informed (Fey + Perplexity Finance + Monarch) multi-benchmark,
 * multi-timeframe performance comparison chart.
 * Supports: Since Pitch (T+1 Open), 1D, 5D, 1M, 3M, 6M, YTD, 1Y + % Return / $ Price+Volume + custom benchmarks.
 */
export function BenchmarkChart({
  stockTicker,
  stockLabel,
  stockBars,
  benchmarkBarsMap,
  primaryBenchmark = 'IWM',
  entryTradeDate = null,
}: {
  stockTicker: string;
  stockLabel: string;
  stockBars: DailyBar[];
  benchmarkBarsMap: Record<string, DailyBar[]>;
  primaryBenchmark?: string;
  entryTradeDate?: string | null;
}) {
  const [timeframe, setTimeframe] = useState<TimeframeKey>(entryTradeDate ? 'PITCH' : '3M');
  const [mode, setMode] = useState<ChartMode>('percent');
  const [activeBenchmarks, setActiveBenchmarks] = useState<string[]>([primaryBenchmark]);
  const [extraBenchmarks, setExtraBenchmarks] = useState<Record<string, DailyBar[]>>({});
  const [intradayMap, setIntradayMap] = useState<Record<string, DailyBar[]>>({});
  const [loading1D, setLoading1D] = useState(false);

  const [customInput, setCustomInput] = useState('');
  const [addingCustom, setAddingCustom] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const allBenchMap = useMemo(
    () => ({ ...benchmarkBarsMap, ...extraBenchmarks }),
    [benchmarkBarsMap, extraBenchmarks]
  );

  function getBenchmarkColor(ticker: string): string {
    const preset = PRESET_BENCHMARKS.find((b) => b.ticker === ticker);
    if (preset) return preset.color;
    const idx = Math.abs(
      ticker.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
    );
    return CUSTOM_COLORS[idx % CUSTOM_COLORS.length];
  }

  async function ensureIntraday(tickers: string[]) {
    const missing = tickers.filter((t) => !intradayMap[t]);
    if (!missing.length) return;
    setLoading1D(true);
    try {
      const results = await Promise.all(
        missing.map(async (t) => {
          const res = await fetch(`/api/market/benchmark?ticker=${encodeURIComponent(t)}&mode=intraday`);
          if (!res.ok) return [t, [] as DailyBar[]] as const;
          const json = await res.json();
          return [t, (json.bars ?? []) as DailyBar[]] as const;
        })
      );
      setIntradayMap((prev) => {
        const next = { ...prev };
        for (const [t, bars] of results) {
          if (bars.length >= 2) next[t] = bars;
        }
        return next;
      });
    } finally {
      setLoading1D(false);
    }
  }

  async function selectTimeframe(tf: TimeframeKey) {
    setTimeframe(tf);
    setHoverIdx(null);
    if (tf === '1D') {
      await ensureIntraday([stockTicker, ...activeBenchmarks]);
    }
  }

  async function toggleBenchmark(ticker: string) {
    setCustomError(null);
    if (activeBenchmarks.includes(ticker)) {
      setActiveBenchmarks((prev) => prev.filter((t) => t !== ticker));
      return;
    }

    // Fetch daily bars on demand if not preloaded
    if (!allBenchMap[ticker]?.length) {
      setAddingCustom(true);
      try {
        const res = await fetch(`/api/market/benchmark?ticker=${encodeURIComponent(ticker)}`);
        const json = await res.json();
        if (!res.ok || !json.bars?.length) {
          setCustomError(json.error || `Could not load ${ticker}`);
          return;
        }
        setExtraBenchmarks((prev) => ({ ...prev, [ticker]: json.bars }));
      } catch {
        setCustomError(`Network error loading ${ticker}`);
        return;
      } finally {
        setAddingCustom(false);
      }
    }

    setActiveBenchmarks((prev) => [...prev, ticker]);
    if (timeframe === '1D') {
      void ensureIntraday([ticker]);
    }
  }

  async function handleAddCustom(e: React.FormEvent) {
    e.preventDefault();
    const sym = customInput.trim().toUpperCase();
    if (!sym) return;
    if (sym === stockTicker.toUpperCase()) {
      setCustomError('That ticker is already the primary stock.');
      return;
    }
    if (activeBenchmarks.includes(sym)) {
      setCustomInput('');
      return;
    }
    setAddingCustom(true);
    setCustomError(null);
    try {
      const res = await fetch(`/api/market/benchmark?ticker=${encodeURIComponent(sym)}`);
      const json = await res.json();
      if (!res.ok || !json.bars?.length) {
        setCustomError(json.error || `Ticker "${sym}" not found.`);
        return;
      }
      setExtraBenchmarks((prev) => ({ ...prev, [sym]: json.bars }));
      setActiveBenchmarks((prev) => [...prev, sym]);
      setCustomInput('');
      if (timeframe === '1D') {
        void ensureIntraday([sym]);
      }
    } catch {
      setCustomError('Could not fetch custom benchmark right now.');
    } finally {
      setAddingCustom(false);
    }
  }

  // Build aligned timeframe series
  const chartData = useMemo(() => {
    const sortedDaily = [...stockBars].sort((a, b) => a.date.localeCompare(b.date));
    const isIntraday = timeframe === '1D' && (intradayMap[stockTicker]?.length ?? 0) >= 2;

    let windowBars: DailyBar[] = [];
    if (isIntraday) {
      windowBars = intradayMap[stockTicker];
    } else if (sortedDaily.length >= 2) {
      const latestDate = sortedDaily[sortedDaily.length - 1].date;
      const latestMs = Date.parse(`${latestDate}T12:00:00Z`);
      if (timeframe === '1D') {
        windowBars = sortedDaily.slice(-2);
      } else if (timeframe === '5D') {
        windowBars = sortedDaily.slice(-6);
      } else if (timeframe === '1M') {
        const cutoff = new Date(latestMs - 31 * 86_400_000).toISOString().slice(0, 10);
        windowBars = sortedDaily.filter((b) => b.date >= cutoff);
      } else if (timeframe === '3M') {
        const cutoff = new Date(latestMs - 92 * 86_400_000).toISOString().slice(0, 10);
        windowBars = sortedDaily.filter((b) => b.date >= cutoff);
      } else if (timeframe === '6M') {
        const cutoff = new Date(latestMs - 183 * 86_400_000).toISOString().slice(0, 10);
        windowBars = sortedDaily.filter((b) => b.date >= cutoff);
      } else if (timeframe === 'YTD') {
        const yearStart = `${latestDate.slice(0, 4)}-01-01`;
        windowBars = sortedDaily.filter((b) => b.date >= yearStart);
      } else if (timeframe === '1Y') {
        const cutoff = new Date(latestMs - 366 * 86_400_000).toISOString().slice(0, 10);
        windowBars = sortedDaily.filter((b) => b.date >= cutoff);
      } else {
        // PITCH (Since T+1 Open)
        const start = entryTradeDate || sortedDaily[0].date;
        windowBars = sortedDaily.filter((b) => b.date >= start);
      }
      if (windowBars.length < 2) windowBars = sortedDaily.slice(-Math.min(30, sortedDaily.length));
    }

    if (windowBars.length < 2) return { points: [], isIntraday: false };

    const usePitchOpenBase = timeframe === 'PITCH' && !isIntraday;
    const stockBase = usePitchOpenBase
      ? splitAdjOpen(windowBars[0]) || windowBars[0].adjClose
      : windowBars[0].adjClose;

    // Prepare benchmark lookup maps
    const benchSeries: Record<string, { map: Map<string, DailyBar>; base: number; lastVal: number }> = {};
    for (const sym of activeBenchmarks) {
      const sourceBars = isIntraday
        ? intradayMap[sym] ?? []
        : allBenchMap[sym] ?? [];
      if (sourceBars.length < 2) continue;
      const map = new Map(sourceBars.map((b) => [b.date, b]));
      const firstBar =
        map.get(windowBars[0].date) ??
        sourceBars.find((b) => b.date >= windowBars[0].date) ??
        sourceBars[0];
      const base = usePitchOpenBase
        ? splitAdjOpen(firstBar) || firstBar.adjClose
        : firstBar.adjClose;
      if (base > 0) {
        benchSeries[sym] = { map, base, lastVal: firstBar.adjClose };
      }
    }

    const points = windowBars.map((bar) => {
      const benchmarks: Record<string, number> = {};
      for (const [sym, info] of Object.entries(benchSeries)) {
        const bBar = info.map.get(bar.date);
        if (bBar) info.lastVal = bBar.adjClose;
        benchmarks[sym] = Number((((info.lastVal - info.base) / info.base) * 100).toFixed(2));
      }
      return {
        date: bar.date,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.adjClose,
        volume: bar.volume,
        stockPct: Number((((bar.adjClose - stockBase) / stockBase) * 100).toFixed(2)),
        benchmarks,
      };
    });

    return { points, isIntraday };
  }, [stockBars, intradayMap, stockTicker, timeframe, entryTradeDate, activeBenchmarks, allBenchMap]);

  const { points, isIntraday } = chartData;

  if (!points.length) {
    return (
      <div style={{ padding: 20, color: 'var(--text-muted)', fontSize: 13.5 }}>
        Awaiting daily trading sessions to render benchmark comparison chart.
      </div>
    );
  }

  const last = points[points.length - 1];
  const activeIdx = hoverIdx !== null && hoverIdx >= 0 && hoverIdx < points.length ? hoverIdx : points.length - 1;
  const focused = points[activeIdx];
  const stockColor = last.stockPct >= 0 ? '#0e6f55' : '#be123c';

  // Compute Y-axis bounds & nice ticks
  const yValues =
    mode === 'price'
      ? points.map((p) => p.close)
      : [
          0,
          ...points.map((p) => p.stockPct),
          ...activeBenchmarks.flatMap((sym) =>
            points.map((p) => p.benchmarks[sym]).filter((v): v is number => typeof v === 'number')
          ),
        ];

  const rawMin = Math.min(...yValues);
  const rawMax = Math.max(...yValues);
  const padAmt = (rawMax - rawMin || 1) * 0.08;
  const ticks = computeNiceTicks(rawMin - padAmt, rawMax + padAmt, 5);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const yRange = yMax - yMin || 1;

  // Chart SVG dimensions (generous right margin for Fey-style endpoint value pills)
  const W = 720;
  const H = 290;
  const padL = 54;
  const padR = 96;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const getX = (i: number) =>
    padL + (points.length > 1 ? (i / (points.length - 1)) * plotW : 0);
  const getY = (val: number) => padT + plotH - ((val - yMin) / yRange) * plotH;

  const stockPolyline = points
    .map((p, i) => `${getX(i).toFixed(1)},${getY(mode === 'price' ? p.close : p.stockPct).toFixed(1)}`)
    .join(' ');

  const baselineY = mode === 'percent' ? getY(0) : padT + plotH;
  const areaPath = `M ${getX(0).toFixed(1)},${baselineY.toFixed(1)} L ${points
    .map((p, i) => `${getX(i).toFixed(1)},${getY(mode === 'price' ? p.close : p.stockPct).toFixed(1)}`)
    .join(' L ')} L ${getX(points.length - 1).toFixed(1)},${baselineY.toFixed(1)} Z`;

  // X-axis ticks (5 evenly spaced dates)
  const xTickCount = Math.min(5, points.length);
  const xTickIndices = Array.from({ length: xTickCount }, (_, idx) =>
    Math.round((idx / Math.max(1, xTickCount - 1)) * (points.length - 1))
  );

  // Volume bars (for Price mode)
  const maxVol = Math.max(...points.map((p) => p.volume), 1);

  // Pitch entry vertical marker index (when viewing wider window than PITCH)
  const pitchMarkerIdx =
    entryTradeDate && timeframe !== 'PITCH' && timeframe !== '1D'
      ? points.findIndex((p) => p.date >= entryTradeDate)
      : -1;

  // Fey-style right-edge endpoint labels with simple vertical collision avoidance
  const rawEndpoints = [
    {
      key: stockTicker,
      label:
        mode === 'price'
          ? `${stockTicker} $${last.close.toFixed(2)}`
          : `${stockTicker} ${last.stockPct >= 0 ? '+' : ''}${last.stockPct.toFixed(1)}%`,
      y: getY(mode === 'price' ? last.close : last.stockPct),
      color: stockColor,
    },
    ...(mode === 'percent'
      ? activeBenchmarks
          .filter((sym) => typeof last.benchmarks[sym] === 'number')
          .map((sym) => ({
            key: sym,
            label: `${sym} ${last.benchmarks[sym] >= 0 ? '+' : ''}${last.benchmarks[sym].toFixed(1)}%`,
            y: getY(last.benchmarks[sym]),
            color: getBenchmarkColor(sym),
          }))
      : []),
  ].sort((a, b) => a.y - b.y);

  const placedEndpoints: typeof rawEndpoints = [];
  for (const ep of rawEndpoints) {
    let y = Math.max(padT + 8, Math.min(padT + plotH - 8, ep.y));
    const prev = placedEndpoints[placedEndpoints.length - 1];
    if (prev && y - prev.y < 20) {
      y = Math.min(padT + plotH - 6, prev.y + 20);
    }
    placedEndpoints.push({ ...ep, y });
  }

  function handlePointerMove(e: React.MouseEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(padL, Math.min(padL + plotW, relX));
    const idx = Math.round(((clamped - padL) / plotW) * (points.length - 1));
    setHoverIdx(idx);
  }

  const primaryBenchPct = focused.benchmarks[activeBenchmarks[0] ?? primaryBenchmark];
  const spreadAlpha =
    typeof primaryBenchPct === 'number'
      ? Number((focused.stockPct - primaryBenchPct).toFixed(1))
      : null;

  const timeframes: { key: TimeframeKey; label: string }[] = [
    { key: '1D', label: '1D' },
    { key: '5D', label: '5D' },
    { key: '1M', label: '1M' },
    { key: '3M', label: '3M' },
    { key: '6M', label: '6M' },
    { key: 'YTD', label: 'YTD' },
    { key: '1Y', label: '1Y' },
    ...(entryTradeDate ? [{ key: 'PITCH' as TimeframeKey, label: 'Since Pitch' }] : []),
  ];

  const customAddedTickers = activeBenchmarks.filter(
    (sym) => !PRESET_BENCHMARKS.some((p) => p.ticker === sym)
  );

  return (
    <div>
      {/* Top Toolbar: Timeframes + View Mode Toggle (Perplexity Finance pattern) */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div
          role="tablist"
          aria-label="Chart timeframe"
          style={{
            display: 'inline-flex',
            gap: 2,
            padding: 3,
            borderRadius: 9,
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-hairline)',
            flexWrap: 'wrap',
          }}
        >
          {timeframes.map((tf) => (
            <button
              key={tf.key}
              type="button"
              role="tab"
              aria-selected={timeframe === tf.key}
              onClick={() => selectTimeframe(tf.key)}
              style={{
                border: 'none',
                borderRadius: 6,
                padding: '5px 10px',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                background: timeframe === tf.key ? '#ffffff' : 'transparent',
                color: timeframe === tf.key ? 'var(--text-primary)' : 'var(--text-muted)',
                boxShadow: timeframe === tf.key ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
              }}
            >
              {tf.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div
            style={{
              display: 'inline-flex',
              padding: 3,
              borderRadius: 9,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <button
              type="button"
              onClick={() => setMode('percent')}
              style={{
                border: 'none',
                borderRadius: 6,
                padding: '4px 9px',
                fontSize: 11.5,
                fontWeight: 600,
                cursor: 'pointer',
                background: mode === 'percent' ? '#ffffff' : 'transparent',
                color: mode === 'percent' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              % Compare
            </button>
            <button
              type="button"
              onClick={() => setMode('price')}
              style={{
                border: 'none',
                borderRadius: 6,
                padding: '4px 9px',
                fontSize: 11.5,
                fontWeight: 600,
                cursor: 'pointer',
                background: mode === 'price' ? '#ffffff' : 'transparent',
                color: mode === 'price' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              $ Price &amp; Vol
            </button>
          </div>
          {loading1D && (
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Loading 1D…</span>
          )}
        </div>
      </div>

      {/* Benchmark Comparison Controls (Fey + Monarch multi-series selector) */}
      {mode === 'percent' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 12,
            padding: '8px 10px',
            borderRadius: 9,
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginRight: 2 }}>
              Compare:
            </span>
            {PRESET_BENCHMARKS.map((b) => {
              const active = activeBenchmarks.includes(b.ticker);
              const val = focused.benchmarks[b.ticker];
              return (
                <button
                  key={b.ticker}
                  type="button"
                  onClick={() => toggleBenchmark(b.ticker)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '4px 9px',
                    borderRadius: 999,
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: active ? `1.5px solid ${b.color}` : '1px solid var(--border-strong)',
                    background: active ? '#ffffff' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                  title={b.label}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: active ? b.color : '#cbd5e1',
                    }}
                  />
                  <span className="mono">{b.ticker}</span>
                  {active && typeof val === 'number' && (
                    <span className="mono" style={{ color: b.color }}>
                      {val >= 0 ? '+' : ''}
                      {val.toFixed(1)}%
                    </span>
                  )}
                </button>
              );
            })}

            {customAddedTickers.map((sym) => {
              const color = getBenchmarkColor(sym);
              const val = focused.benchmarks[sym];
              return (
                <span
                  key={sym}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '4px 8px',
                    borderRadius: 999,
                    fontSize: 11.5,
                    fontWeight: 600,
                    border: `1.5px solid ${color}`,
                    background: '#ffffff',
                  }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
                  <span className="mono">{sym}</span>
                  {typeof val === 'number' && (
                    <span className="mono" style={{ color }}>
                      {val >= 0 ? '+' : ''}
                      {val.toFixed(1)}%
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${sym}`}
                    onClick={() => toggleBenchmark(sym)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      display: 'inline-flex',
                      cursor: 'pointer',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <X size={12} />
                  </button>
                </span>
              );
            })}
          </div>

          <form onSubmit={handleAddCustom} style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value.toUpperCase())}
              placeholder="+ Ticker (e.g. XLP)"
              maxLength={10}
              aria-label="Add custom benchmark ticker"
              style={{
                width: 118,
                padding: '4px 8px',
                fontSize: 11.5,
                borderRadius: 7,
                border: '1px solid var(--border-strong)',
                background: '#ffffff',
                fontFamily: 'var(--font-mono)',
              }}
            />
            <button
              type="submit"
              disabled={addingCustom || !customInput.trim()}
              className="btn btn-secondary btn-sm"
              style={{ padding: '4px 8px', fontSize: 11.5 }}
            >
              <Plus size={12} />
              {addingCustom ? '…' : 'Add'}
            </button>
          </form>
        </div>
      )}

      {customError && (
        <div style={{ fontSize: 12, color: 'var(--accent-crimson)', marginBottom: 8 }}>
          {customError}
        </div>
      )}

      {/* Live Readout Strip (updates dynamically as you scrub across dates!) */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 8,
          fontSize: 12.5,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
            {stockLabel}
          </span>
          <span className="mono" style={{ fontWeight: 700, color: stockColor }}>
            ${focused.close.toFixed(2)} ({focused.stockPct >= 0 ? '+' : ''}
            {focused.stockPct.toFixed(2)}%)
          </span>
          <span className="mono" style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
            {focused.date}
            {mode === 'price' && focused.volume > 0
              ? ` · Vol ${(focused.volume / 1_000_000).toFixed(2)}M`
              : ''}
          </span>
        </div>

        {mode === 'percent' && spreadAlpha !== null && activeBenchmarks[0] && (
          <span className={`pill mono ${spreadAlpha >= 0 ? 'pill-emerald' : 'pill-crimson'}`}>
            {spreadAlpha >= 0 ? '+' : ''}
            {spreadAlpha.toFixed(1)}% vs. {activeBenchmarks[0]}
          </span>
        )}
      </div>

      {/* Main Interactive SVG Chart */}
      <div style={{ position: 'relative' }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: '100%', height: 'auto', display: 'block', cursor: 'crosshair' }}
          onMouseMove={handlePointerMove}
          onMouseLeave={() => setHoverIdx(null)}
          role="img"
          aria-label={`${stockLabel} ${timeframe} performance chart`}
        >
          <defs>
            <linearGradient id={`area-grad-${stockTicker}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stockColor} stopOpacity="0.18" />
              <stop offset="100%" stopColor={stockColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Nice Y-Axis Labels */}
          {ticks.map((t) => {
            const y = getY(t);
            const isZero = mode === 'percent' && Math.abs(t) < 0.001;
            return (
              <g key={t}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke={isZero ? '#94a3b8' : '#ebe8df'}
                  strokeWidth={isZero ? '1.1' : '0.85'}
                  strokeDasharray={isZero ? '4 4' : undefined}
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="10.5"
                  fill={isZero ? '#334155' : '#64748b'}
                  fontWeight={isZero ? 700 : 400}
                  className="mono"
                >
                  {mode === 'price'
                    ? `$${t >= 100 ? Math.round(t) : t.toFixed(t < 10 ? 2 : 0)}`
                    : `${t > 0 ? '+' : ''}${Number.isInteger(t) ? t : t.toFixed(1)}%`}
                </text>
              </g>
            );
          })}

          {/* Pitch T+1 Entry Vertical Marker (when zoomed out to 6M / YTD / 1Y) */}
          {pitchMarkerIdx > 0 && pitchMarkerIdx < points.length - 1 && (
            <g>
              <line
                x1={getX(pitchMarkerIdx)}
                y1={padT}
                x2={getX(pitchMarkerIdx)}
                y2={padT + plotH}
                stroke="#0e6f55"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.7"
              />
              <text
                x={Math.min(padL + plotW - 44, getX(pitchMarkerIdx) + 4)}
                y={padT + 10}
                fontSize="9.5"
                fontWeight={700}
                fill="#0e6f55"
                className="mono"
              >
                Pitch Open
              </text>
            </g>
          )}

          {/* Subtle Volume Bars in Price Mode (Perplexity pattern) */}
          {mode === 'price' &&
            points.map((p, i) => {
              const barH = (p.volume / maxVol) * (plotH * 0.22);
              const bw = Math.max(1.5, plotW / points.length - 1.5);
              return (
                <rect
                  key={`v-${p.date}`}
                  x={getX(i) - bw / 2}
                  y={padT + plotH - barH}
                  width={bw}
                  height={barH}
                  fill={p.close >= p.open ? 'rgba(14,111,85,0.22)' : 'rgba(190,18,60,0.22)'}
                />
              );
            })}

          {/* Soft Gradient Area Fill */}
          <path d={areaPath} fill={`url(#area-grad-${stockTicker})`} />

          {/* Active Benchmark Lines */}
          {mode === 'percent' &&
            activeBenchmarks.map((sym) => {
              const pts = points
                .map((p, i) => {
                  const v = p.benchmarks[sym];
                  if (typeof v !== 'number') return null;
                  return `${getX(i).toFixed(1)},${getY(v).toFixed(1)}`;
                })
                .filter((x): x is string => Boolean(x));
              if (pts.length < 2) return null;
              return (
                <polyline
                  key={sym}
                  fill="none"
                  stroke={getBenchmarkColor(sym)}
                  strokeWidth="1.8"
                  strokeDasharray={sym === activeBenchmarks[0] ? '5 3' : '3 3'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={pts.join(' ')}
                  opacity="0.9"
                />
              );
            })}

          {/* Primary Stock Line */}
          <polyline
            fill="none"
            stroke={stockColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={stockPolyline}
          />

          {/* Fey-style Right-Edge Colored Endpoint Pills */}
          {placedEndpoints.map((ep) => (
            <g key={ep.key}>
              <rect
                x={padL + plotW + 6}
                y={ep.y - 9}
                width={86}
                height={18}
                rx={5}
                fill={ep.color}
              />
              <text
                x={padL + plotW + 49}
                y={ep.y + 3.5}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight={700}
                fill="#ffffff"
                className="mono"
              >
                {ep.label}
              </text>
            </g>
          ))}

          {/* X-Axis Evenly Spaced Date Labels (Monarch pattern) */}
          {xTickIndices.map((idx) => (
            <text
              key={`x-${idx}`}
              x={getX(idx)}
              y={H - 8}
              textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
              fontSize="10"
              fill="#64748b"
              className="mono"
            >
              {formatAxisDate(points[idx].date, isIntraday)}
            </text>
          ))}

          {/* Interactive Crosshair & Hover Dots */}
          {hoverIdx !== null && (
            <g>
              <line
                x1={getX(activeIdx)}
                y1={padT}
                x2={getX(activeIdx)}
                y2={padT + plotH}
                stroke="#334155"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={getX(activeIdx)}
                cy={getY(mode === 'price' ? focused.close : focused.stockPct)}
                r="4.5"
                fill={stockColor}
                stroke="#ffffff"
                strokeWidth="2"
              />
              {mode === 'percent' &&
                activeBenchmarks.map((sym) => {
                  const v = focused.benchmarks[sym];
                  if (typeof v !== 'number') return null;
                  return (
                    <circle
                      key={`dot-${sym}`}
                      cx={getX(activeIdx)}
                      cy={getY(v)}
                      r="3.5"
                      fill={getBenchmarkColor(sym)}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                  );
                })}
            </g>
          )}
        </svg>

        {/* Floating Tooltip Card on Hover (Perplexity + Fey pattern) */}
        {hoverIdx !== null && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: activeIdx > points.length * 0.55 ? 64 : undefined,
              right: activeIdx <= points.length * 0.55 ? 108 : undefined,
              background: 'rgba(255, 255, 255, 0.96)',
              border: '1px solid var(--border-strong)',
              borderRadius: 10,
              padding: '8px 11px',
              boxShadow: '0 8px 24px rgba(15,23,42,0.12)',
              fontSize: 11.5,
              pointerEvents: 'none',
              minWidth: 168,
            }}
          >
            <div className="mono" style={{ fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
              {focused.date}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 2 }}>
              <span style={{ color: stockColor, fontWeight: 700 }}>{stockTicker}</span>
              <span className="mono" style={{ fontWeight: 700 }}>
                ${focused.close.toFixed(2)} ({focused.stockPct >= 0 ? '+' : ''}
                {focused.stockPct.toFixed(2)}%)
              </span>
            </div>
            {mode === 'price' ? (
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                O ${focused.open.toFixed(2)} · H ${focused.high.toFixed(2)} · L ${focused.low.toFixed(2)}
              </div>
            ) : (
              activeBenchmarks.map((sym) => {
                const v = focused.benchmarks[sym];
                if (typeof v !== 'number') return null;
                return (
                  <div
                    key={`tip-${sym}`}
                    style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}
                  >
                    <span style={{ color: getBenchmarkColor(sym), fontWeight: 600 }}>{sym}</span>
                    <span className="mono">
                      {v >= 0 ? '+' : ''}
                      {v.toFixed(2)}%
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Footer Meta */}
      <div
        className="mono"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
          fontSize: 11,
          color: 'var(--text-muted)',
          marginTop: 6,
        }}
      >
        <span>
          Window: {points[0].date} → {last.date} ({points.length}{' '}
          {isIntraday ? '5m bars' : 'trading days'})
        </span>
        <span>Hover chart to inspect exact daily values · Hover off for latest</span>
      </div>
    </div>
  );
}
