'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePro } from '@/context/ProContext';
import { formatDay } from '@/lib/format';
import type { StockOption } from '@/lib/portfolio';
import type { HoldingInput, HoldingResult, ResultsAnswer } from '@/lib/results';
import { LineChart } from '@/components/LineChart';
import { DateCell, NumberCell } from '@/components/PositionCells';
import { Pct } from '@/components/ui';
import styles from './MyResults.module.css';

const money = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

function Gap({ value }: { value: number }) {
  const rounded = Math.round(value);
  return (
    <span className={`mono ${rounded > 0 ? 'up' : rounded < 0 ? 'down' : ''}`}>
      {rounded > 0 && '+'}
      {money(rounded)}
    </span>
  );
}

/** Asks again only when a holding changes. The old answer stays on screen until the new one arrives. */
function useResults(holdings: HoldingInput[], shares: number) {
  const asked = holdings.length ? JSON.stringify({ holdings }) : null;
  const [answer, setAnswer] = useState<{ to: string; shares: number; data: ResultsAnswer | null } | null>(null);
  useEffect(() => {
    if (!asked) return;
    const controller = new AbortController();
    fetch('/api/my-results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: asked,
      signal: controller.signal,
    })
      .then(async (res) => setAnswer({ to: asked, shares, data: res.ok ? await res.json() : null }))
      .catch(() => !controller.signal.aborted && setAnswer({ to: asked, shares, data: null }));
    return () => controller.abort();
  }, [asked, shares]);
  return {
    data: asked ? (answer?.data ?? null) : null,
    /** The share total this answer was asked with, which turns its proportions back into dollars. */
    shares: answer?.shares ?? 0,
    failed: asked !== null && answer?.to === asked && !answer.data,
  };
}

export function MyResults({ stocks }: { stocks: StockOption[] }) {
  const { portfolio, ready, updatePosition } = usePro();
  const byTicker = useMemo(() => new Map(stocks.map((s) => [s.ticker, s])), [stocks]);
  const complete = portfolio.positions.filter((p) => p.shares && p.boughtOn && byTicker.has(p.ticker));
  const owned = complete.reduce((s, p) => s + p.shares!, 0);
  const { data, shares, failed } = useResults(
    complete.map((p) => ({ ticker: p.ticker, size: p.shares! / owned, costBasis: p.costBasis, boughtOn: p.boughtOn! })),
    owned
  );

  if (!ready) return <div className="card muted">Opening your portfolio</div>;
  if (!portfolio.positions.length) {
    return (
      <div className="empty">
        <p style={{ marginTop: 0 }}>Add the stocks you own first. Then tell us how many shares, and when you bought them.</p>
        <Link href="/portfolio" className="btn btn-primary">
          Add my stocks
        </Link>
      </div>
    );
  }

  const resultOf = new Map<string, HoldingResult>(data?.holdings.map((h) => [h.ticker, h]));
  const covered = portfolio.positions
    .filter((p) => byTicker.has(p.ticker))
    .sort((a, b) => {
      const gap = (t: string) => {
        const r = resultOf.get(t);
        return r ? r.value - r.indexValue : -Infinity;
      };
      return gap(b.ticker) - gap(a.ticker);
    });
  const uncovered = portfolio.positions.filter((p) => !byTicker.has(p.ticker));
  const total = data?.total;
  const gap = total ? (total.value - total.indexValue) * shares : 0;
  const unsure = data?.holdings.filter((h) => h.unsure) ?? [];
  const late = data?.holdings.filter((h) => h.late) ?? [];

  return (
    <div className={styles.desk}>
      {total ? (
        <section className="card">
          <h2 className={styles.answer}>
            {Math.round(gap) === 0 ? (
              'You are level with the S&P 500.'
            ) : (
              <>
                You are <span className={gap > 0 ? 'up' : 'down'}>{money(Math.abs(gap))}</span> {gap > 0 ? 'ahead of' : 'behind'}{' '}
                the S&amp;P 500.
              </>
            )}
          </h2>
          <dl className="figures">
            <div>
              <dt>You put in</dt>
              <dd>{money(total.cost * shares)}</dd>
            </div>
            <div>
              <dt>Your stocks</dt>
              <dd>
                {money(total.value * shares)}
                <small>
                  <Pct value={total.returnPct} />
                </small>
              </dd>
            </div>
            <div>
              <dt>Same dollars in the S&amp;P 500</dt>
              <dd>
                {money(total.indexValue * shares)}
                <small>
                  <Pct value={total.indexPct} />
                </small>
              </dd>
            </div>
          </dl>
          {data.dates.length > 1 && (
            <LineChart
              label="Profit on your stocks against the same dollars in the S&P 500"
              dates={data.dates}
              series={[
                { label: 'Your stocks', color: 'var(--series-1)', values: data.mine },
                { label: 'Same dollars in the S&P 500', color: 'var(--series-2)', values: data.index },
              ]}
            />
          )}
          <p className="muted small" style={{ marginBottom: 0 }}>
            Profit as a share of all the money you put in. Stocks you have sold are not here, so this can look better or worse
            than your account.
          </p>
        </section>
      ) : (
        <div className="empty">
          {failed
            ? 'We could not work this out just now. Reload the page to try again.'
            : complete.length
              ? data
                ? 'We have no closing price after those dates yet. Come back tomorrow.'
                : 'Working it out'
              : 'Fill in the shares and the day you bought for at least one stock below.'}
        </div>
      )}

      <section>
        <div className="section-head">
          <h2>Stock by stock</h2>
          <p>
            One date per stock. If you bought in steps, use the day of the largest purchase. Leave the cost empty to use that
            day’s close.
          </p>
        </div>
        <ul className={styles.list}>
          {covered.map((p) => {
            const stock = byTicker.get(p.ticker)!;
            const r = p.shares && p.boughtOn ? resultOf.get(p.ticker) : undefined;
            return (
              <li key={p.ticker} className="card">
                <Link href={`/stocks/${stock.slug}`} className={styles.name}>
                  <span className="ticker-badge">{p.ticker}</span> {stock.name}
                </Link>
                <div className={styles.inputs}>
                  <label>
                    Shares
                    <NumberCell
                      label={`Shares of ${p.ticker}`}
                      value={p.shares}
                      onSave={(v) => updatePosition(p.ticker, { shares: v })}
                    />
                  </label>
                  <label>
                    Average cost
                    <NumberCell
                      label={`Average cost of ${p.ticker}`}
                      value={p.costBasis}
                      onSave={(v) => updatePosition(p.ticker, { costBasis: v })}
                    />
                  </label>
                  <label>
                    Bought on
                    <DateCell
                      label={`Day you bought ${p.ticker}`}
                      value={p.boughtOn}
                      onSave={(v) => updatePosition(p.ticker, { boughtOn: v })}
                    />
                  </label>
                </div>
                {r ? (
                  <dl className={styles.result}>
                    <div>
                      <dt>You</dt>
                      <dd>
                        <Pct value={r.returnPct} />
                      </dd>
                    </div>
                    <div>
                      <dt>S&amp;P 500</dt>
                      <dd>
                        <Pct value={r.indexPct} />
                      </dd>
                    </div>
                    <div>
                      <dt>{r.value >= r.indexValue ? 'Ahead by' : 'Behind by'}</dt>
                      <dd>
                        <Gap value={(r.value - r.indexValue) * shares} />
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className={`muted small ${styles.result}`}>
                    {data?.missing.includes(p.ticker) && p.shares && p.boughtOn
                      ? 'No closing price since that day yet.'
                      : 'Add shares and a date to compare.'}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        {late.length > 0 && data?.pricesFrom && (
          <p className="muted small">
            Our prices start on {formatDay(data.pricesFrom)}, or on the day a stock listed. You bought{' '}
            {late.map((h) => h.ticker).join(', ')} before that, so {late.length === 1 ? 'it is' : 'they are'} measured from the
            first day we have, on both sides.
          </p>
        )}
        {unsure.length > 0 && (
          <p className="muted small">
            {unsure.map((h) => h.ticker).join(', ')} split or paid out a large part of its value since you bought. Our prices
            cannot tell which, so compare that result with your broker.
          </p>
        )}
        {uncovered.length > 0 && (
          <p className="muted small">Not covered yet, so left out: {uncovered.map((p) => p.ticker).join(', ')}.</p>
        )}
        <p className="muted small">
          Your amounts stay in this browser or in your account. To work this out we send proportions, the
          price you paid and the day you bought, and never how many shares you own.
        </p>
      </section>
    </div>
  );
}
