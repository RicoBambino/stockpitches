'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import { useInbox } from '@/context/InboxContext';
import { usePro } from '@/context/ProContext';
import { formatUsdCompact } from '@/lib/format';
import { parseHoldings } from '@/lib/holdings';
import type { CoverageCard } from '@/lib/portfolio';
import { useCards } from '@/lib/use-cards';
import { FirstWeek } from '@/components/FirstWeek';
import { DateCell, NumberCell } from '@/components/PositionCells';
import { Health, Pct, Side, SignalMeter } from '@/components/ui';
import styles from './PortfolioDesk.module.css';

const EXAMPLE = ['LKQ', 'SNDA', 'RBLX', 'MELI', 'SYM'];

const money = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export function PortfolioDesk({ coverage }: { coverage: CoverageCard[] }) {
  const pro = usePro();
  const inbox = useInbox();
  const { portfolio, ready, isPro, authenticated, limits, saveState } = pro;
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const { cards: byTicker, looking, unread } = useCards(coverage, portfolio.positions.map((p) => p.ticker));

  const rows = portfolio.positions.map((position) => {
    const card = byTicker.get(position.ticker) ?? null;
    const value = card && !card.outside && position.shares ? position.shares * card.currentPrice : null;
    const cost = position.shares && position.costBasis ? position.shares * position.costBasis : null;
    return { position, card, value, gain: value !== null && cost ? (value / cost - 1) * 100 : null };
  });
  // The shares below need someone's call or a price, so stocks we only know from filings stay out.
  const covered = rows.filter((r) => r.card && !r.card.outside);
  const unpriced = rows.filter((r) => r.card?.outside).length;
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

  function add(items: { ticker: string; shares?: number | null; costBasis?: number | null }[]) {
    if (!items.length) {
      setNote('We could not find a ticker in that. Try LKQ, MELI, RBLX.');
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
      <FirstWeek />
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
            placeholder={'LKQ, MELI, RBLX\nor paste rows from your broker: ticker, shares, average cost'}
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
          <p style={{ marginTop: 0 }}>Your portfolio is empty. Add a few tickers above, or let us walk you through it.</p>
          <p className={styles.starts}>
            <Link href="/start" className="btn btn-primary">
              Set it up in three steps
            </Link>
            <button type="button" className="btn btn-secondary" onClick={() => add(EXAMPLE.map((ticker) => ({ ticker })))}>
              Load five example stocks
            </button>
          </p>
        </div>
      ) : (
        <>
          <dl className="figures">
            {total > 0 && (
              <div>
                <dt>Value</dt>
                <dd>
                  {money(total)}
                  {unpriced > 0 && <small>without {unpriced} we have no price for</small>}
                </dd>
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

          <nav className={styles.next} aria-label="More about these stocks">
            <Link href="/portfolio/inbox">
              <strong>{inbox.status === 'ready' ? `${inbox.unread} unread` : 'Inbox'}</strong>
              <span>What changed on your stocks</span>
            </Link>
            <Link href="/portfolio/results">
              <strong>Results</strong>
              <span>You against the S&P 500</span>
            </Link>
            <Link href="/portfolio/checkup">
              <strong>Checkup</strong>
              <span>Where your money is concentrated</span>
            </Link>
            <Link href="/portfolio/journal">
              <strong>Journal</strong>
              <span>Why you own each one</span>
            </Link>
            <Link href="/calendar?show=mine">
              <strong>Calendar</strong>
              <span>When your companies should report</span>
            </Link>
            <Link href={`/compare?stocks=${covered.slice(0, 4).map((r) => r.card!.ticker.toLowerCase()).join(',')}`}>
              <strong>Compare</strong>
              <span>Your stocks side by side</span>
            </Link>
          </nav>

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
                          {looking ? 'Reading its filings' : unread.has(position.ticker) ? 'We could not read its filings just now' : 'Not a US-listed stock we know'}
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
                        <label>
                          Bought on
                          <DateCell label={`Day you bought ${card.ticker}`} value={position.boughtOn} onSave={(boughtOn) => pro.updatePosition(position.ticker, { boughtOn })} />
                        </label>
                        <div>
                          Price
                          {card.outside ? (
                            <strong className="muted">No price yet</strong>
                          ) : (
                            <strong className="mono">
                              ${card.currentPrice.toFixed(2)} <Pct value={card.priceChange1dPct} />
                            </strong>
                          )}
                        </div>
                        <div hidden={card.outside}>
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
                        {!card.calls.length && (
                          <li className="muted">{card.outside ? 'No current call from the authors we follow. We read its filings for you.' : 'Discussed, but nobody has made a clear call.'}</li>
                        )}
                        {card.outside && card.revenueGrowthYoyPct !== null && <li>Revenue {card.revenueGrowthYoyPct < 0 ? 'fell' : 'grew'} {Math.abs(card.revenueGrowthYoyPct)}%</li>}
                        {card.outside && card.operatingMarginPct !== null && <li>Operating margin {card.operatingMarginPct}%</li>}
                        {card.insiderBuyers > 0 && (
                          <li>
                            {card.insiderBuyers} {card.insiderBuyers === 1 ? 'insider' : 'insiders'} bought {formatUsdCompact(card.insiderBuyUsd)}
                          </li>
                        )}
                        {!card.outside && (
                          <li>
                            <span className="muted small">Signal</span> <SignalMeter score={card.signal} />
                          </li>
                        )}
                      </ul>
                    </>
                  ) : (
                    <p className="muted small" style={{ margin: '8px 0 0' }}>
                      {looking ? 'This takes a few seconds the first time.' : 'It stays on your list. If one of our authors writes about it, you will hear from us.'}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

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
