'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Check, X } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import styles from './FirstWeek.module.css';

const HIDDEN = 'stockpitches_first_week_hidden';
/** With fewer, most weeks bring nothing to read. */
const ENOUGH_STOCKS = 3;

const nothing = () => () => {};
const isHidden = () => {
  try {
    return localStorage.getItem(HIDDEN) !== null;
  } catch {
    return false;
  }
};

/** What makes the site useful, one small thing at a time. Gone for good once done or dismissed. */
export function FirstWeek() {
  const { portfolio, ready, authenticated } = usePro();
  const before = useSyncExternalStore(nothing, isHidden, () => true);
  const [hidden, setHidden] = useState(false);
  if (!ready || before || hidden) return null;

  const steps = [
    { done: portfolio.positions.length >= ENOUGH_STOCKS, title: `Add ${ENOUGH_STOCKS} stocks you own`, why: 'We read their filings for you from then on.', href: '#holdings', go: 'Add stocks' },
    { done: portfolio.read.length > 0, title: 'Read what changed on them', why: 'The last two months are already in your inbox.', href: '/portfolio/inbox', go: 'Open the inbox' },
    { done: portfolio.cases.length + portfolio.theses.length > 0, title: 'Follow one case', why: 'We tell you when a claim behind it fails or comes true.', href: '/', go: 'Pick a call' },
    { done: portfolio.follows.length > 0, title: 'Follow an author with a record you like', why: 'You see their next call the day we find it.', href: '/authors', go: 'See the records' },
    { done: portfolio.priceAlerts.length > 0, title: 'Name a price you are waiting for', why: 'One note when it gets there, and nothing before.', href: '/portfolio/alerts', go: 'Set a price' },
    { done: authenticated, title: 'Sign in to keep it', why: 'Your list is only in this browser until you do.', href: '/login?next=/portfolio', go: 'Sign in' },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done);

  function dismiss() {
    setHidden(true);
    try {
      localStorage.setItem(HIDDEN, '1');
    } catch {
      // Private windows may refuse. It then comes back on the next visit.
    }
  }

  return (
    <section className={`card ${styles.week}`} aria-labelledby="first-week">
      <header>
        <div>
          <h2 id="first-week">Your first week</h2>
          <p className="muted small">
            {done} of {steps.length} done. One small step a day is plenty.
          </p>
        </div>
        <button type="button" className={styles.close} onClick={dismiss} aria-label="Hide this list">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <ol>
        {steps.map((s) => (
          <li key={s.title} className={s.done ? styles.done : undefined}>
            <span className={styles.mark}>{s.done && <Check size={14} aria-hidden="true" />}</span>
            <span className={styles.text}>
              <strong>
                {s.title}
                {s.done && <span className="visually-hidden"> (done)</span>}
              </strong>
              {!s.done && <span className="muted small">{s.why}</span>}
            </span>
            {!s.done && (
              <Link href={s.href} className={`btn btn-sm ${s === next ? 'btn-primary' : 'btn-secondary'}`}>
                {s.go}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
