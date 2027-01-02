'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import { describeThesis, formatMetric, gradeUserThesis, type CoverageCard } from '@/lib/portfolio';
import { useCards } from '@/lib/use-cards';
import { describeFilter, parseScreen, runScreen } from '@/lib/screener';
import { CaseList } from '@/components/CaseList';
import { MarketSwitch } from '@/components/MarketSwitch';
import { PriceAlertForm, PriceAlertRow } from '@/components/PriceAlertForm';
import { findStock, StockPicker } from '@/components/StockPicker';
import { UpgradeNote } from '@/components/ui';
import styles from './AlertsDesk.module.css';

const STATUS_TEXT = { holds: 'Holds', fails: 'Fails', no_data: 'No data' } as const;

export function AlertsDesk({ coverage }: { coverage: CoverageCard[] }) {
  const { portfolio, ready, isPro, limits, removeThesis, removeScreen } = usePro();
  const [text, setText] = useState('');
  const { cards: byTicker } = useCards(coverage, portfolio.theses.map((t) => t.ticker));
  const sectors = useMemo(() => new Map(coverage.map((c) => [c.sectorSlug, c.sector])), [coverage]);
  const stock = findStock(coverage, text);

  if (!ready) return <div className="card muted">Opening your alerts</div>;
  const places = (used: number, limit: number) => !isPro && <span className="muted small">{`${used} of ${limit} free places used`}</span>;

  return (
    <div className={styles.desk}>
      {!isPro && <UpgradeNote>These all show up in your inbox. Pro emails them to you as well, and keeps many more.</UpgradeNote>}

      <section>
        <div className="section-head">
          <h2>Prices</h2>
          {places(portfolio.priceAlerts.length, limits.priceAlerts)}
        </div>
        <div className={styles.split}>
          <div className="card">
            <StockPicker label="Stock" stocks={coverage} value={text} onChange={setText} />
            {stock && stock.currentPrice > 0 ? (
              <PriceAlertForm key={stock.ticker} ticker={stock.ticker} last={stock.currentPrice} />
            ) : (
              <p className="muted small" style={{ margin: '10px 0 0' }}>
                {text.length > 1 && !coverage.some((c) => c.ticker.startsWith(text.toUpperCase()))
                  ? 'We do not follow prices for that one yet. Try a stock from the list.'
                  : 'Pick a stock to see its last close.'}
              </p>
            )}
          </div>
          {portfolio.priceAlerts.length ? (
            <ul className={styles.rows}>
              {portfolio.priceAlerts.map((a) => (
                <PriceAlertRow key={a.id} alert={a} last={byTicker.get(a.ticker)?.currentPrice ?? null} showTicker />
              ))}
            </ul>
          ) : (
            <p className="muted">No price alerts yet. Each one stays until its price is reached or you remove it.</p>
          )}
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>Your own checks</h2>
          {places(portfolio.theses.length, limits.theses)}
          <p>Decide in advance what would change your mind. Open any stock and set the number your case depends on.</p>
        </div>
        {portfolio.theses.length ? (
          <ul className={styles.checks}>
            {portfolio.theses.map((t) => {
              const card = byTicker.get(t.ticker);
              const grade = gradeUserThesis(t, card);
              return (
                <li key={t.id}>
                  <strong className={grade.status === 'holds' ? 'up' : grade.status === 'fails' ? 'down' : 'muted'}>
                    {STATUS_TEXT[grade.status]}
                  </strong>
                  <span>
                    {card ? (
                      <Link href={`/stocks/${card.slug}`} className="ticker-badge">
                        {t.ticker}
                      </Link>
                    ) : (
                      <span className="ticker-badge">{t.ticker}</span>
                    )}{' '}
                    {describeThesis(t)}
                    {grade.observed !== null && <span className="muted">. Now {formatMetric(t.metric, grade.observed)}</span>}
                  </span>
                  <button type="button" className={styles.icon} onClick={() => removeThesis(t.id)} aria-label={`Remove check on ${t.ticker}`}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted">
            None yet.{' '}
            <Link href={portfolio.positions.length ? '/portfolio' : '/#ideas'} className="text-link">
              Pick a stock
            </Link>{' '}
            to write your first one.
          </p>
        )}
      </section>

      <section id="cases">
        <div className="section-head">
          <h2>Cases you follow</h2>
          {places(portfolio.cases.length, limits.cases)}
          <p>Every claim behind a call, held against each new filing. We tell you when one fails or comes true.</p>
        </div>
        <CaseList />
      </section>

      <section>
        <div className="section-head">
          <h2>Across the market</h2>
          <p>
            For stocks that are not on your list.{' '}
            <Link href="/insiders" className="text-link">
              See the latest groups
            </Link>
          </p>
        </div>
        <div className="card">
          <MarketSwitch />
        </div>
      </section>

      <section id="screens">
        <div className="section-head">
          <h2>Saved screens</h2>
          {places(portfolio.screens.length, limits.screens)}
          <p>We tell you when a stock starts to match.</p>
        </div>
        {portfolio.screens.length ? (
          <ul className={styles.checks}>
            {portfolio.screens.map((s) => {
              const filters = parseScreen(s.query);
              const matches = runScreen(coverage, filters);
              const fresh = matches.filter((m) => !s.known.includes(m.ticker));
              return (
                <li key={s.id}>
                  <strong className="mono">{matches.length}</strong>
                  <span>
                    <Link href={`/screener?${s.query}`} className="text-link">
                      {s.name}
                    </Link>
                    {fresh.length > 0 && <span className={styles.fresh}>{fresh.length} new: {fresh.slice(0, 4).map((m) => m.ticker).join(', ')}</span>}
                    <span className={`muted small ${styles.filters}`}>{filters.map((f) => describeFilter(f, sectors)).join('. ')}</span>
                  </span>
                  <button type="button" className={styles.icon} onClick={() => removeScreen(s.id)} aria-label={`Remove screen ${s.name}`}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted">
            None yet.{' '}
            <Link href="/screener" className="text-link">
              Build a screen
            </Link>{' '}
            and save it.
          </p>
        )}
      </section>
    </div>
  );
}
