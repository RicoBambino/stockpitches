'use client';

import { useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { useInbox } from '@/context/InboxContext';
import { usePro } from '@/context/ProContext';
import { formatDay } from '@/lib/format';
import { describePriceAlert, formatPrice } from '@/lib/inbox';
import type { PriceAlert } from '@/lib/portfolio';
import styles from './PriceAlertForm.module.css';

const STEPS = [-20, -10, 10, 20];

const awayText = (price: number, last: number) => {
  const pct = Math.abs((price / last - 1) * 100);
  return `${pct < 0.05 ? 'Right at' : `${pct.toFixed(1)}% ${price > last ? 'above' : 'below'}`} the last close of ${formatPrice(last)}`;
};

/** One field. Which side of today's price it is on says whether we wait for a rise or a fall. */
export function PriceAlertForm({ ticker, last }: { ticker: string; last: number }) {
  const { addPriceAlert, limits, isPro } = usePro();
  const [text, setText] = useState('');
  const [message, setMessage] = useState<React.ReactNode>(null);
  const price = Number(text);
  const valid = text !== '' && Number.isFinite(price) && price > 0 && Math.abs(price / last - 1) >= 0.0005;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const result = addPriceAlert({ ticker, price, direction: price > last ? 'above' : 'below', basePrice: last });
    if (result === 'limit') {
      setMessage(
        <>
          Free accounts keep {limits.priceAlerts} price alerts.{' '}
          <Link href="/pricing" className="text-link">
            Pro keeps more
          </Link>
        </>
      );
      return;
    }
    setMessage(
      result === 'exists' ? 'You already have that one.' : `Set. We tell you once, in your inbox${isPro ? ' and by email' : ''}.`
    );
    if (result === 'added') setText('');
  }

  return (
    <form onSubmit={submit} className={styles.form}>
      <label className="field">
        Tell me when {ticker} closes at
        <span className={styles.price}>
          <span aria-hidden="true">$</span>
          <input
            className="input-control mono"
            type="number"
            min="0"
            step="any"
            required
            inputMode="decimal"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setMessage(null);
            }}
          />
        </span>
      </label>
      <div className={styles.steps} role="group" aria-label="Set a price from the last close">
        {STEPS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setText((last * (1 + s / 100)).toFixed(2));
              setMessage(null);
            }}
          >
            {s > 0 ? '+' : '−'}
            {Math.abs(s)}%
          </button>
        ))}
      </div>
      <p className="muted small" role="status">
        {message ?? (text && price > 0 ? `${awayText(price, last)}.` : `The last close was ${formatPrice(last)}.`)}
      </p>
      <button type="submit" className="btn btn-primary" disabled={!valid}>
        Set alert
      </button>
    </form>
  );
}

export function PriceAlertRow({ alert, last, showTicker = false }: { alert: PriceAlert; last: number | null; showTicker?: boolean }) {
  const { removePriceAlert } = usePro();
  const { reached } = useInbox();
  const day = reached[alert.id];
  return (
    <li className={styles.row}>
      <div>
        {showTicker && <span className="ticker-badge">{alert.ticker}</span>} {showTicker ? describePriceAlert(alert) : describePriceAlert(alert).replace(/^c/, 'C')}
        <span className={`small ${day ? 'up' : 'muted'}`}>
          {day ? `Reached on ${formatDay(day)}` : last ? `Waiting. ${awayText(alert.price, last)}` : 'Waiting'}
        </span>
      </div>
      <button
        type="button"
        onClick={() => removePriceAlert(alert.id)}
        aria-label={`Remove the alert for ${alert.ticker} at ${formatPrice(alert.price)}`}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </li>
  );
}

/** The sidebar card on a stock page. */
export function PriceAlertCard({ ticker, last }: { ticker: string; last: number }) {
  const { portfolio } = usePro();
  const mine = portfolio.priceAlerts.filter((a) => a.ticker === ticker);
  return (
    <section className="card">
      <h2>Price alert</h2>
      {mine.length > 0 && (
        <ul className={styles.rows}>
          {mine.map((a) => (
            <PriceAlertRow key={a.id} alert={a} last={last} />
          ))}
        </ul>
      )}
      <PriceAlertForm ticker={ticker} last={last} />
    </section>
  );
}
