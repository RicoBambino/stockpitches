'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePro } from '@/context/ProContext';
import {
  describeThesis,
  formatMetric,
  gradeUserThesis,
  THESIS_METRICS,
  type ThesisMetric,
} from '@/lib/portfolio';
import type { Company } from '@/lib/types';
import styles from './AddCheck.module.css';

const STATUS_TEXT = { holds: 'Holds', fails: 'Fails', no_data: 'No data yet' } as const;

export function AddCheck({ ticker, name, values }: { ticker: string; name: string; values: Pick<Company, ThesisMetric> }) {
  const { portfolio, addThesis, removeThesis, limits, isPro } = usePro();
  const available = (Object.keys(THESIS_METRICS) as ThesisMetric[]).filter((m) => values[m] !== null && !(m === 'currentPrice' && values[m] === 0));
  const [metric, setMetric] = useState<ThesisMetric>(available[0] ?? 'currentPrice');
  const [operator, setOperator] = useState<'>=' | '<='>('>=');
  const [target, setTarget] = useState('');
  const [message, setMessage] = useState<React.ReactNode>(null);
  const mine = portfolio.theses.filter((t) => t.ticker === ticker);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const result = addThesis({ ticker, metric, operator, target: Number(target), note: '' });
    if (result === 'added') {
      setTarget('');
      setMessage('Saved. It is graded again after every update.');
    } else if (result === 'exists') setMessage('You already have that check.');
    else
      setMessage(
        <>
          Free accounts keep {limits.theses} check at a time.{' '}
          <Link href="/pricing" className="text-link">
            Pro removes the limit
          </Link>
        </>
      );
  }

  return (
    <section className="card">
      <h2>What would change your mind?</h2>
      <p className={styles.lead}>
        Write down the number your case for {name} depends on. We grade it after each filing
        {isPro ? ' and email you when it fails.' : '. Pro emails you when it fails.'}
      </p>
      {mine.length > 0 && (
        <ul className={styles.mine}>
          {mine.map((t) => {
            const grade = gradeUserThesis(t, values);
            return (
              <li key={t.id}>
                <div>
                  <strong className={grade.status === 'holds' ? 'up' : grade.status === 'fails' ? 'down' : 'muted'}>
                    {STATUS_TEXT[grade.status]}
                  </strong>{' '}
                  {describeThesis(t)}
                  {grade.observed !== null && <span className="muted small"> Now {formatMetric(t.metric, grade.observed)}.</span>}
                </div>
                <button type="button" className={styles.remove} onClick={() => removeThesis(t.id)}>
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!available.length && <p className="muted small">We have no figures for this one, so there is nothing to check yet.</p>}
      <form onSubmit={submit} className={styles.form} hidden={!available.length}>
        <label className="field">
          Number
          <select className="select-control" value={metric} onChange={(e) => setMetric(e.target.value as ThesisMetric)}>
            {available.map((m) => (
              <option key={m} value={m}>
                {THESIS_METRICS[m].label}, now {formatMetric(m, values[m]!)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Stays
          <select className="select-control" value={operator} onChange={(e) => setOperator(e.target.value as '>=' | '<=')}>
            <option value=">=">at least</option>
            <option value="<=">at most</option>
          </select>
        </label>
        <label className="field">
          Limit
          <input
            className="input-control"
            type="number"
            step="any"
            required
            inputMode="decimal"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!available.length}>
          Save this check
        </button>
      </form>
      {message && (
        <p className="small" role="status" style={{ margin: '10px 0 0' }}>
          {message}
        </p>
      )}
    </section>
  );
}
