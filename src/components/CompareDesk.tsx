'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, X } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import { useAddress } from '@/lib/address';
import { MAX_COMPARED, parseCompared, strongest } from '@/lib/compare';
import { formatDay, formatMarketCap, formatUsdCompact } from '@/lib/format';
import type { CoverageCard } from '@/lib/portfolio';
import { sinceNewestLong } from '@/lib/screener';
import type { ChangeSeries, SeriesRange } from '@/lib/series';
import { AddToPortfolio } from '@/components/AddToPortfolio';
import { LineChart } from '@/components/LineChart';
import { findStock, StockPicker } from '@/components/StockPicker';
import { Health, Pct, Side, SignalMeter } from '@/components/ui';
import styles from './CompareDesk.module.css';

const RANGES: Record<SeriesRange, string> = { '3m': '3 months', '6m': '6 months', '1y': '1 year' };
/** The index keeps the amber it has on every other chart. */
const INDEX_COLOR = 'var(--series-2)';
const STOCK_COLORS = ['var(--series-1)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)'];

interface Row {
  label: string;
  better: 'high' | 'low' | null;
  value: (c: CoverageCard) => number | null;
  show?: (v: number) => React.ReactNode;
}

const pct = (v: number) => `${v}%`;
const times = (v: number) => `${v}x`;

const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: 'The case',
    rows: [
      { label: 'Signal', better: 'high', value: (c) => c.signal, show: (v) => <SignalMeter score={v} /> },
      { label: 'Price since the newest pitch', better: null, value: sinceNewestLong, show: (v) => <Pct value={v} /> },
      { label: 'Insider buying, 180 days', better: 'high', value: (c) => c.insiderBuyUsd || null, show: formatUsdCompact },
    ],
  },
  {
    title: 'The business',
    rows: [
      { label: 'Revenue growth', better: 'high', value: (c) => c.revenueGrowthYoyPct, show: pct },
      { label: 'Operating margin', better: 'high', value: (c) => c.operatingMarginPct, show: pct },
      { label: 'Return on capital', better: 'high', value: (c) => c.roicPct, show: pct },
      { label: 'Net debt to EBITDA', better: 'low', value: (c) => c.netDebtEbitda, show: times },
    ],
  },
  {
    title: 'The price',
    rows: [
      { label: 'Market value', better: null, value: (c) => (c.marketCapUsdM > 1 ? c.marketCapUsdM : null), show: formatMarketCap },
      { label: 'Price to earnings', better: 'low', value: (c) => c.peRatio, show: times },
      { label: 'EV to EBITDA', better: 'low', value: (c) => c.evEbitda, show: times },
      { label: 'Free cash flow yield', better: 'high', value: (c) => c.fcfYieldPct, show: pct },
    ],
  },
];

/** A stock keeps its color while others come and go. */
function assignColors(before: Record<string, number>, tickers: string[]): Record<string, number> {
  const kept = Object.fromEntries(tickers.filter((t) => t in before).map((t) => [t, before[t]]));
  for (const t of tickers) {
    if (t in kept) continue;
    const used = new Set(Object.values(kept));
    kept[t] = STOCK_COLORS.findIndex((_, i) => !used.has(i));
  }
  return kept;
}

function Chart({ tickers, range, colors }: { tickers: string[]; range: SeriesRange; colors: Record<string, number> }) {
  const asked = `/api/compare?stocks=${tickers.join(',')}&range=${range}`;
  const [answer, setAnswer] = useState<{ to: string; data: ChangeSeries | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(asked, { signal: controller.signal })
      .then(async (res) => setAnswer({ to: asked, data: res.ok ? await res.json() : null }))
      .catch(() => !controller.signal.aborted && setAnswer({ to: asked, data: null }));
    return () => controller.abort();
  }, [asked]);

  // The old chart stays until the new one arrives, so the page does not jump.
  const data = answer?.data;
  if (!answer) return <p className={`muted ${styles.wait}`}>Loading the chart</p>;
  if (!data) return <p className="muted">We could not load the chart. Reload the page to try again.</p>;
  if (!data.series.length) return <p className="muted">We do not have prices for these stocks yet.</p>;
  return (
    <>
      <LineChart
        label={`Percent change of ${tickers.join(', ')} and the S&P 500`}
        height={320}
        dates={data.dates}
        series={data.series.map((s) => ({
          label: s.ticker === 'SPY' ? 'S&P 500' : s.ticker,
          color: s.ticker === 'SPY' ? INDEX_COLOR : STOCK_COLORS[colors[s.ticker] ?? 0],
          endLabel: s.ticker === 'SPY' ? 'S&P' : s.ticker,
          values: s.values,
        }))}
      />
      {(data.shortenedBy || data.missing.length > 0) && (
        <p className="muted small">
          {data.shortenedBy && `The chart starts on ${formatDay(data.dates[0])}, when our prices for ${data.shortenedBy} begin. `}
          {data.missing.length > 0 && `No prices yet for ${data.missing.join(', ')}.`}
        </p>
      )}
    </>
  );
}

export function CompareDesk({ cards, pairs }: { cards: CoverageCard[]; pairs: { sector: string; tickers: string[] }[] }) {
  const { portfolio } = usePro();
  const [address, setAddress] = useAddress();
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [colors, setColors] = useState<Record<string, number>>({});

  const tickers = parseCompared(address.get('stocks'), cards);
  const rangeParam = address.get('range') ?? '1y';
  const range: SeriesRange = Object.hasOwn(RANGES, rangeParam) ? (rangeParam as SeriesRange) : '1y';
  const chosen = tickers.map((t) => cards.find((c) => c.ticker === t)!);
  if (Object.keys(colors).length !== tickers.length || tickers.some((t) => !(t in colors))) {
    setColors(assignColors(colors, tickers));
  }

  const write = (next: string[], nextRange = range) =>
    setAddress(
      [next.length && `stocks=${next.map((t) => t.toLowerCase()).join(',')}`, nextRange !== '1y' && `range=${nextRange}`]
        .filter(Boolean)
        .join('&')
    );

  function add(e: React.FormEvent) {
    e.preventDefault();
    const stock = findStock(cards, text);
    if (!stock) return setNote('We do not cover that one yet. Pick a stock from the list.');
    setText('');
    setNote(tickers.includes(stock.ticker) ? `${stock.ticker} is already here.` : null);
    if (!tickers.includes(stock.ticker)) write([...tickers, stock.ticker]);
  }

  const full = tickers.length >= MAX_COMPARED;
  const held = portfolio.positions
    .map((p) => p.ticker)
    .filter((t) => !tickers.includes(t) && cards.some((c) => c.ticker === t))
    .slice(0, 8);

  return (
    <div className={styles.desk}>
      <div className={styles.controls}>
        {full ? (
          <p className="muted small">Four is the most that stays readable. Remove one to add another.</p>
        ) : (
          <form onSubmit={add}>
            <StockPicker label="Add a stock" hideLabel stocks={cards} value={text} onChange={setText} />
            <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
              Add
            </button>
          </form>
        )}
        {!full && held.length > 0 && (
          <div className={styles.held} role="group" aria-label="Add one of your stocks">
            <span className="muted small">Yours:</span>
            {held.map((t) => (
              <button key={t} type="button" onClick={() => write([...tickers, t])}>
                <Plus size={13} aria-hidden="true" /> {t}
              </button>
            ))}
          </div>
        )}
        <p className="small" role="status">
          {note}
        </p>
      </div>

      {chosen.length === 0 ? (
        <div className="empty">
          <p style={{ marginTop: 0 }}>Add two or more stocks, or start with a pair people are writing about.</p>
          <p className={styles.pairs}>
            {pairs.map((p) => (
              <button key={p.sector} type="button" className="btn btn-secondary" onClick={() => write(p.tickers)}>
                {p.tickers.join(' and ')}
              </button>
            ))}
          </p>
        </div>
      ) : (
        <>
          <section className="card">
            <div className={styles.chartHead}>
              <h2>Change in price</h2>
              <div className="segmented" role="group" aria-label="Period">
                {(Object.keys(RANGES) as SeriesRange[]).map((r) => (
                  <button key={r} type="button" aria-pressed={range === r} onClick={() => write(tickers, r)}>
                    {RANGES[r]}
                  </button>
                ))}
              </div>
            </div>
            <Chart tickers={tickers} range={range} colors={colors} />
          </section>

          <div className={`table-card ${styles.wrap}`} tabIndex={0} role="region" aria-label="Side by side">
            <table className={styles.table}>
              <thead>
                <tr>
                  <td />
                  {chosen.map((c) => (
                    <th key={c.ticker} scope="col">
                      <span className={styles.key} style={{ background: STOCK_COLORS[colors[c.ticker] ?? 0] }} aria-hidden="true" />
                      <button type="button" onClick={() => write(tickers.filter((t) => t !== c.ticker))} aria-label={`Remove ${c.ticker}`}>
                        <X size={15} aria-hidden="true" />
                      </button>
                      <Link href={`/stocks/${c.slug}`}>
                        <span className="ticker-badge">{c.ticker}</span>
                        <span className={styles.name}>{c.name}</span>
                      </Link>
                      <span className="muted small">{c.sector}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Last close</th>
                  {chosen.map((c) => (
                    <td key={c.ticker}>
                      {c.currentPrice > 0 ? (
                        <>
                          <span className="mono">${c.currentPrice.toFixed(2)}</span> <Pct value={c.priceChange1dPct} />
                        </>
                      ) : (
                        <span className="muted">n/a</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">Who said what</th>
                  {chosen.map((c) => (
                    <td key={c.ticker}>
                      {c.calls.length ? (
                        <ul className={styles.calls}>
                          {c.calls.slice(0, 3).map((k) => (
                            <li key={k.id}>
                              <Side direction={k.direction} /> <Link href={`/calls/${k.id}`}>{k.authorFirm}</Link>
                              {k.alphaPct !== null && (
                                <span className="small">
                                  {' '}
                                  <Pct value={k.alphaPct} />
                                </span>
                              )}
                            </li>
                          ))}
                          {c.calls.length > 3 && <li className="muted small">and {c.calls.length - 3} more</li>}
                        </ul>
                      ) : (
                        <span className="muted">Mentioned, no clear call</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">SEC checks, newest call</th>
                  {chosen.map((c) => (
                    <td key={c.ticker}>{c.calls[0] ? <Health value={c.calls[0].health} /> : <span className="muted">n/a</span>}</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">Next report</th>
                  {chosen.map((c) => (
                    <td key={c.ticker}>
                      {c.nextReport ? `around ${formatDay(c.nextReport)}` : <span className="muted">n/a</span>}
                    </td>
                  ))}
                </tr>
              </tbody>
              {GROUPS.map((g) => (
                <tbody key={g.title}>
                  <tr className={styles.group}>
                    <th scope="rowgroup" colSpan={chosen.length + 1}>
                      {g.title}
                    </th>
                  </tr>
                  {g.rows.map((row) => {
                    const values = chosen.map(row.value);
                    const best = strongest(values, row.better);
                    return (
                      <tr key={row.label}>
                        <th scope="row">{row.label}</th>
                        {values.map((v, i) => (
                          <td key={chosen[i].ticker} className={best === i ? styles.best : undefined}>
                            {v === null ? <span className="muted">n/a</span> : <span className="mono">{row.show ? row.show(v) : v}</span>}
                            {best === i && <span className={styles.tag}>{row.better === 'high' ? 'Highest' : 'Lowest'}</span>}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              ))}
              <tfoot>
                <tr>
                  <td />
                  {chosen.map((c) => (
                    <td key={c.ticker}>
                      <AddToPortfolio ticker={c.ticker} />
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="muted small">
            The tag marks the highest or lowest figure in a row. It is not a verdict: a low price to earnings can mean cheap or
            in trouble. Figures come from SEC filings and the last close.
          </p>
        </>
      )}
    </div>
  );
}
