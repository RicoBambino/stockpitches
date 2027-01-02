'use client';

import { inPoints } from '@/lib/format';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePro } from '@/context/ProContext';
import { BIG_POSITION_PCT, BIG_SECTOR_PCT, runCheckup, type Holding } from '@/lib/checkup';
import type { CoverageCard } from '@/lib/portfolio';
import type { MixResult } from '@/lib/series';
import { useCards } from '@/lib/use-cards';
import { LineChart } from '@/components/LineChart';
import { UpgradeNote } from '@/components/ui';
import styles from './CheckupDesk.module.css';

const MAX_BARS = 8;
const MAX_LINKS = 10;

function Bars({ items }: { items: { key: string; label: React.ReactNode; pct: number }[] }) {
  const top = items.slice(0, items.length > MAX_BARS + 1 ? MAX_BARS : items.length);
  const rest = items.slice(top.length);
  const rows = rest.length
    ? [...top, { key: 'rest', label: `${rest.length} more`, pct: rest.reduce((s, i) => s + i.pct, 0) }]
    : top;
  const max = Math.max(...rows.map((r) => r.pct));
  return (
    <ul className={styles.bars}>
      {rows.map((r) => (
        <li key={r.key}>
          <span>{r.label}</span>
          <span className={styles.track} aria-hidden="true">
            <span style={{ width: `${(r.pct / max) * 100}%` }} />
          </span>
          <span className="mono">{r.pct < 1 ? '<1' : Math.round(r.pct)}%</span>
        </li>
      ))}
    </ul>
  );
}

function PastYear({ holdings, byMoney }: { holdings: Holding[]; byMoney: boolean }) {
  const asked = JSON.stringify({ holdings: holdings.map(({ ticker, pct }) => ({ ticker, weight: Math.max(0.01, Math.round(pct * 100) / 100) })) });
  const [answer, setAnswer] = useState<{ to: string; result: MixResult | null; failed: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch('/api/mix', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: asked,
          signal: controller.signal,
        });
        setAnswer({ to: asked, result: res.ok ? (await res.json()).result : null, failed: !res.ok });
      } catch {
        if (!controller.signal.aborted) setAnswer({ to: asked, result: null, failed: true });
      }
    })();
    return () => controller.abort();
  }, [asked]);

  if (answer?.to !== asked) return <p className="muted">Working it out</p>;
  if (answer.failed) return <p className="muted">We could not work this out just now. Reload the page to try again.</p>;
  if (!answer.result) return <p className="muted">None of these stocks has a full year of prices yet.</p>;
  const { dates, mix, index, leftOut, closest } = answer.result;
  const gap = Math.round((mix[mix.length - 1] - index[index.length - 1]) * 10) / 10;
  return (
    <>
      <p>
        Bought a year ago in today’s proportions{byMoney ? '' : ', with the same amount in each'}, this mix would be{' '}
        <strong>
          {inPoints(gap)} {gap >= 0 ? 'ahead of' : 'behind'}
        </strong>{' '}
        the S&P 500.
      </p>
      <LineChart
        label="Your mix against the S&P 500 over the past year"
        dates={dates}
        series={[
          { label: 'Your mix today', color: 'var(--series-1)', values: mix },
          { label: 'S&P 500', color: 'var(--series-2)', values: index },
        ]}
      />
      <p className="muted small">
        This is hindsight. You already know which stocks you own today, so the line tends to flatter. It is not what you
        earned, and it says nothing about next year.
        {leftOut.length > 0 && ` Left out, because we do not have a full year of prices: ${leftOut.join(', ')}.`}
      </p>
      <h3>Do they move together?</h3>
      <p>
        {closest
          ? `${closest.a} and ${closest.b} moved most alike over the past six months (correlation ${closest.correlation.toFixed(2)}, where 1 is in lockstep). Owning both spreads your risk less than it seems.`
          : holdings.length > 1
            ? 'No two of your stocks moved closely together over the past six months.'
            : 'Add a second stock to compare how they move.'}
      </p>
    </>
  );
}

export function CheckupDesk({ coverage, asOf }: { coverage: CoverageCard[]; asOf: string }) {
  const { portfolio, ready, isPro } = usePro();
  const [by, setBy] = useState<'stock' | 'sector'>('stock');
  const { cards } = useCards(coverage, portfolio.positions.map((p) => p.ticker));

  if (!ready) return <div className="card muted">Opening your portfolio</div>;
  if (!portfolio.positions.length) {
    return (
      <div className="empty">
        <p style={{ marginTop: 0 }}>Add the stocks you own first. Share counts make the checkup sharper, but it works without them.</p>
        <Link href="/start" className="btn btn-primary">
          Add my stocks
        </Link>
      </div>
    );
  }

  const { byMoney, holdings, sectors, findings } = runCheckup(portfolio, cards, asOf);
  return (
    <div className={styles.desk}>
      <section aria-label="Findings">
        <ol className={styles.findings}>
          {findings.map((f) => (
            <li key={f.id} className={styles[f.tone]}>
              <h2>{f.title}</h2>
              <p>
                {f.detail}{' '}
                {f.link && (
                  <Link href={f.link.href} className="text-link">
                    {f.link.label}
                  </Link>
                )}
              </p>
              <p className={styles.stocks}>
                {f.stocks.slice(0, MAX_LINKS).map((s) =>
                  s.slug ? (
                    <Link key={s.ticker} href={`/stocks/${s.slug}`} className="ticker-badge">
                      {s.ticker}
                    </Link>
                  ) : (
                    <span key={s.ticker} className="ticker-badge">
                      {s.ticker}
                    </span>
                  )
                )}
                {f.stocks.length > MAX_LINKS && <span className="muted small">and {f.stocks.length - MAX_LINKS} more</span>}
              </p>
            </li>
          ))}
        </ol>
        <p className="muted small">
          We point out a stock above {BIG_POSITION_PCT}% and a sector above {BIG_SECTOR_PCT}%. Those lines are ours, not a rule.
        </p>
      </section>

      {holdings.length > 0 && (
        <section className="card">
          <div className={styles.head}>
            <h2>Where it sits</h2>
            <div className="segmented" role="group" aria-label="Group by">
              <button type="button" aria-pressed={by === 'stock'} onClick={() => setBy('stock')}>
                Stock
              </button>
              <button type="button" aria-pressed={by === 'sector'} onClick={() => setBy('sector')}>
                Sector
              </button>
            </div>
          </div>
          <Bars
            items={
              by === 'stock'
                ? holdings.map((h) => ({
                    key: h.ticker,
                    pct: h.pct,
                    label: (
                      <Link href={`/stocks/${h.slug}`} title={h.name}>
                        <span className="ticker-badge">{h.ticker}</span> <span className={styles.name}>{h.name}</span>
                      </Link>
                    ),
                  }))
                : sectors.map((s) => ({ key: s.name, label: s.name, pct: s.pct }))
            }
          />
          {!byMoney && (
            <p className="muted small">
              Each stock counts the same for now.{' '}
              <Link href="/portfolio" className="text-link">
                Add share counts
              </Link>{' '}
              to weigh them by money.
            </p>
          )}
        </section>
      )}

      {holdings.length > 0 && (
        <section className={`card ${styles.past}`}>
          <h2>This mix over the past year</h2>
          {isPro ? (
            <PastYear holdings={holdings} byMoney={byMoney} />
          ) : (
            <UpgradeNote>
              Pro charts today’s mix against the S&P 500 over the past year and shows which of your stocks move most alike.
            </UpgradeNote>
          )}
        </section>
      )}
    </div>
  );
}
