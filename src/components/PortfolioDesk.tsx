'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import type { FeedEvent } from '@/engine/events';
import { usePro } from '@/context/ProContext';
import { formatUsdCompact } from '@/lib/format';
import { visibleEvents } from '@/lib/signals';
import { parseHoldings } from '@/lib/holdings';
import { describeThesis, formatMetric, gradeUserThesis, type CoverageCard } from '@/lib/portfolio';
import { EventFeed } from '@/components/EventFeed';
import { Health, Pct, Side, SignalMeter, UpgradeNote } from '@/components/ui';
import styles from './PortfolioDesk.module.css';

const EXAMPLE = ['TPB', 'SNDA', 'RBLX', 'MELI', 'PANW'];

const money = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

function NumberCell({ label, value, onSave }: { label: string; value: number | null; onSave: (v: number | null) => void }) {
  return (
    <input
      key={value ?? 'empty'}
      className={`input-control ${styles.number}`}
      aria-label={label}
      type="number"
      min="0"
      step="any"
      inputMode="decimal"
      placeholder="Add"
      defaultValue={value ?? ''}
      onBlur={(e) => {
        const n = e.target.value === '' ? null : Number(e.target.value);
        if (n !== value && (n === null || n > 0)) onSave(n);
      }}
    />
  );
}

export function PortfolioDesk({
  coverage,
  events,
  cutoff,
}: {
  coverage: CoverageCard[];
  events: FeedEvent[];
  cutoff: string;
}) {
  const pro = usePro();
  const { portfolio, ready, isPro, authenticated, limits, saveState } = pro;
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const byTicker = useMemo(() => new Map(coverage.map((c) => [c.ticker, c])), [coverage]);

  const rows = portfolio.positions.map((position) => {
    const card = byTicker.get(position.ticker) ?? null;
    const value = card && position.shares ? position.shares * card.currentPrice : null;
    const cost = position.shares && position.costBasis ? position.shares * position.costBasis : null;
    return { position, card, value, gain: value !== null && cost ? (value / cost - 1) * 100 : null };
  });
  const covered = rows.filter((r) => r.card);
  const total = rows.reduce((s, r) => s + (r.value ?? 0), 0);
  // Weight by money when we have it for every covered stock, otherwise count each stock equally.
  const useMoney = covered.length > 0 && covered.every((r) => r.value !== null);
  const share = (test: (c: CoverageCard) => boolean) => {
    const hit = covered.filter((r) => test(r.card!));
    if (!covered.length) return 0;
    return Math.round(useMoney ? (hit.reduce((s, r) => s + r.value!, 0) / total) * 100 : (hit.length / covered.length) * 100);
  };
  const sectors = [...covered.reduce((m, r) => m.set(r.card!.sector, (m.get(r.card!.sector) ?? 0) + (useMoney ? r.value! : 1)), new Map<string, number>())]
    .map(([name, v]) => ({ name, pct: Math.round((v / (useMoney ? total : covered.length)) * 100) }))
    .sort((a, b) => b.pct - a.pct);

  const tickers = new Set(portfolio.positions.map((p) => p.ticker));
  const mine = events.filter((e) => tickers.has(e.ticker));
  const visible = visibleEvents(mine, isPro, cutoff);
  const hidden = mine.length - visible.length;

  function add(items: { ticker: string; shares?: number | null; costBasis?: number | null }[]) {
    if (!items.length) {
      setNote('We could not find a ticker in that. Try TPB, MELI, RBLX.');
      return;
    }
    const { added, skipped } = pro.addPositions(items);
    setText('');
    setNote(
      skipped
        ? `Added ${added}. ${skipped} did not fit, because a free portfolio holds ${limits.positions} stocks.`
        : added
          ? `Added ${added} ${added === 1 ? 'stock' : 'stocks'}.`
          : 'Those are already in your portfolio.'
    );
  }

  if (!ready) return <div className="card muted">Opening your portfolio</div>;

  return (
    <div className={styles.desk}>
      <section className="card">
        <form
          className={styles.add}
          onSubmit={(e) => {
            e.preventDefault();
            add(parseHoldings(text));
          }}
        >
          <label className="field" htmlFor="holdings">
            Add stocks
          </label>
          <textarea
            id="holdings"
            className="input-control"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'TPB, MELI, RBLX\nor paste rows from your broker: ticker, shares, average cost'}
          />
          <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
            Add
          </button>
        </form>
        <p className="small muted" role="status" style={{ margin: '10px 0 0' }}>
          {note ??
            (authenticated
              ? { device: 'Saved to your account.', saving: 'Saving.', saved: 'Saved to your account.', error: 'We could not save that change. It is still on this device.' }[saveState]
              : 'Kept in this browser only. Sign in to use it on other devices.')}
        </p>
      </section>

      {rows.length === 0 ? (
        <div className="empty">
          <p style={{ marginTop: 0 }}>Your portfolio is empty. Add a few tickers above, or look around with an example.</p>
          <button type="button" className="btn btn-secondary" onClick={() => add(EXAMPLE.map((ticker) => ({ ticker })))}>
            Load five example stocks
          </button>
        </div>
      ) : (
        <>
          <dl className="figures">
            {total > 0 && (
              <div>
                <dt>Value</dt>
                <dd>{money(total)}</dd>
              </div>
            )}
            <div>
              <dt>Failing checks</dt>
              <dd className={share((c) => c.calls.some((k) => k.health === 'broken')) ? 'down' : ''}>
                {share((c) => c.calls.some((k) => k.health === 'broken'))}%
                <small>{useMoney ? 'of your money' : 'of covered stocks'}</small>
              </dd>
            </div>
            <div>
              <dt>Someone is short</dt>
              <dd>
                {share((c) => c.calls.some((k) => k.direction === 'short'))}%<small>{useMoney ? 'of your money' : 'of covered stocks'}</small>
              </dd>
            </div>
            <div>
              <dt>Insiders buying</dt>
              <dd>
                {share((c) => c.insiderBuyers > 0)}%<small>last 180 days</small>
              </dd>
            </div>
            {sectors[0] && (
              <div>
                <dt>Largest sector</dt>
                <dd>
                  {sectors[0].pct}%<small>{sectors[0].name}</small>
                </dd>
              </div>
            )}
          </dl>

          <section>
            <div className="section-head">
              <h2>What changed for you</h2>
            </div>
            {!isPro && (
              <UpgradeNote>
                {hidden > 0
                  ? `${hidden} newer ${hidden === 1 ? 'change' : 'changes'} on stocks you own. Pro shows them right away and emails you.`
                  : 'Pro emails you when a check fails, an insider buys, or someone makes the case against a stock you own.'}
              </UpgradeNote>
            )}
            {visible.length > 0 ? <EventFeed events={visible.slice(0, 5)} /> : <p className="muted">Nothing yet for these stocks.</p>}
          </section>

          <section>
            <div className="section-head">
              <h2>Your stocks</h2>
              {!isPro && (
                <span className="muted small">
                  {rows.length} of {limits.positions} free places used
                </span>
              )}
            </div>
            <ul className={styles.stocks}>
              {rows.map(({ position, card, value, gain }) => (
                <li key={position.ticker} className="card">
                  <header>
                    <div>
                      {card ? (
                        <Link href={`/stocks/${card.slug}`} className={styles.name}>
                          <span className="ticker-badge">{card.ticker}</span>
                          {card.name}
                        </Link>
                      ) : (
                        <span className={styles.name}>
                          <span className="ticker-badge">{position.ticker}</span>
                          Not covered yet
                        </span>
                      )}
                    </div>
                    <button type="button" className={styles.icon} onClick={() => pro.removePosition(position.ticker)} aria-label={`Remove ${position.ticker}`}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </header>
                  {card ? (
                    <>
                      <div className={styles.money}>
                        <label>
                          Shares
                          <NumberCell label={`Shares of ${card.ticker}`} value={position.shares} onSave={(shares) => pro.updatePosition(position.ticker, { shares })} />
                        </label>
                        <label>
                          Average cost
                          <NumberCell label={`Average cost of ${card.ticker}`} value={position.costBasis} onSave={(costBasis) => pro.updatePosition(position.ticker, { costBasis })} />
                        </label>
                        <div>
                          Price
                          <strong className="mono">
                            ${card.currentPrice.toFixed(2)} <Pct value={card.priceChange1dPct} />
                          </strong>
                        </div>
                        <div>
                          Your result
                          <strong>{gain === null ? <span className="muted">Add shares and cost</span> : <><Pct value={gain} /> <span className="mono muted">{money(value!)}</span></>}</strong>
                        </div>
                      </div>
                      <ul className={styles.facts}>
                        {card.calls.map((k) => (
                          <li key={k.id}>
                            <Side direction={k.direction} />
                            <Link href={`/authors/${k.authorSlug}`}>{k.authorFirm}</Link>
                            {k.alphaPct !== null && (
                              <span>
                                <Pct value={k.alphaPct} /> <span className="muted small">vs index</span>
                              </span>
                            )}
                            <Health value={k.health} />
                          </li>
                        ))}
                        {!card.calls.length && <li className="muted">Discussed, but nobody has made a clear call.</li>}
                        {card.insiderBuyers > 0 && (
                          <li>
                            {card.insiderBuyers} {card.insiderBuyers === 1 ? 'insider' : 'insiders'} bought {formatUsdCompact(card.insiderBuyUsd)}
                          </li>
                        )}
                        <li>
                          <span className="muted small">Signal</span> <SignalMeter score={card.signal} />
                        </li>
                      </ul>
                    </>
                  ) : (
                    <p className="muted small" style={{ margin: '8px 0 0' }}>
                      No author we track has written about it. It will light up here when one does.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <section>
        <div className="section-head">
          <h2>Your own checks</h2>
          <p>
            Decide in advance what would change your mind. Open any stock and set the number your case depends on.
          </p>
        </div>
        {portfolio.theses.length ? (
          <ul className={styles.theses}>
            {portfolio.theses.map((t) => {
              const card = byTicker.get(t.ticker);
              const grade = gradeUserThesis(t, card);
              return (
                <li key={t.id}>
                  <strong className={grade.status === 'holds' ? 'up' : grade.status === 'fails' ? 'down' : 'muted'}>
                    {{ holds: 'Holds', fails: 'Fails', no_data: 'No data' }[grade.status]}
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
                  <button type="button" className={styles.icon} onClick={() => pro.removeThesis(t.id)} aria-label={`Remove check on ${t.ticker}`}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted">
            None yet. <Link href="/#ideas" className="text-link">Pick a stock</Link> to write your first one.
          </p>
        )}
      </section>

      {portfolio.follows.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Authors you follow</h2>
          </div>
          <p className={styles.follows}>
            {portfolio.follows.map((slug) => (
              <Link key={slug} href={`/authors/${slug}`} className="btn btn-secondary btn-sm">
                {coverage.flatMap((c) => c.calls).find((k) => k.authorSlug === slug)?.authorFirm ?? slug}
              </Link>
            ))}
          </p>
        </section>
      )}
    </div>
  );
}
