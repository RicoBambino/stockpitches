'use client';

import { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { CheckChange, ResultsEntry } from '@/engine/results-report';
import { formatDay, inPoints } from '@/lib/format';
import { periodName } from '@/lib/progress';
import { Pct } from '@/components/ui';
import styles from './ResultsCard.module.css';

function Mark({ state, value }: { state: CheckChange['after']; value: number | null }) {
  if (state === 'unknown') return <span className="muted">No figure</span>;
  return (
    <span className={state === 'pass' ? 'up' : 'down'}>
      {state === 'pass' ? <Check size={15} aria-hidden="true" /> : <X size={15} aria-hidden="true" />}
      {state === 'pass' ? 'Passes' : 'Fails'} <span className="mono">{value}%</span>
    </span>
  );
}

/** Results day: what changed, which checks crossed the line, and what the price made of it. */
export function ResultsCard({ name, entries, children }: { name: string; entries: ResultsEntry[]; children?: React.ReactNode }) {
  const [open, setOpen] = useState(0);
  if (!entries.length) return null;
  const { report, announced, reaction } = entries[Math.min(open, entries.length - 1)];
  const checks = report.checks.filter((c) => c.after !== 'unknown');
  const versus = reaction && reaction.indexPct !== null ? Math.round((reaction.stockPct - reaction.indexPct) * 10) / 10 : null;
  return (
    <section className="card" id="results">
      <div className={styles.head}>
        <h2>What the last report changed</h2>
        {entries.length > 1 && (
          <div className="segmented" role="group" aria-label="Report">
            {entries.slice(0, 4).map((e, i) => (
              <button key={e.report.end} type="button" aria-pressed={open === i} onClick={() => setOpen(i)}>
                {periodName(e.report.end)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div aria-live="polite">
        <p className={styles.lead}>
          {report.flipped.length ? (
            <>
              {report.flipped.map((c) => (
                <span key={c.id} className={c.after === 'pass' ? styles.won : styles.lost}>
                  {c.after === 'pass' ? 'Now passes' : 'Now fails'}: {c.label.toLowerCase()}
                </span>
              ))}
            </>
          ) : checks.length ? (
            'No check crossed its line with this report.'
          ) : (
            `Figures for the ${report.span} to ${formatDay(report.end)}.`
          )}
        </p>
        <dl className={styles.figures}>
          {report.figures.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>
                {f.value}
                {f.note && <small className={f.good === null ? '' : f.good ? 'up' : 'down'}>{f.note}</small>}
              </dd>
            </div>
          ))}
        </dl>
        {checks.length > 0 && (
          <div className="table-card">
            <table className={`data-table ${styles.table}`}>
              <thead>
                <tr>
                  <th scope="col">Our standard check</th>
                  <th scope="col">Before</th>
                  <th scope="col">After</th>
                </tr>
              </thead>
              <tbody>
                {checks.map((c) => (
                  <tr key={c.id}>
                    <td>{c.label}</td>
                    <td>
                      <Mark state={c.before} value={c.beforeValue} />
                    </td>
                    <td>
                      <Mark state={c.after} value={c.afterValue} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {open === 0 && children}
        <p className="muted small" style={{ marginBottom: 0 }}>
          {name} announced this on {formatDay(announced)}
          {report.filedAt !== announced && ` and filed the full report on ${formatDay(report.filedAt)}`}.
          {reaction && (
            <>
              {' '}
              From the close on {formatDay(reaction.from)} to the close on {formatDay(reaction.to)} the stock moved{' '}
              <Pct value={reaction.stockPct} />
              {versus !== null && (
                <>
                  , {inPoints(versus)} {versus >= 0 ? 'more' : 'less'} than the S&P 500
                </>
              )}
              .
            </>
          )}
        </p>
      </div>
    </section>
  );
}
