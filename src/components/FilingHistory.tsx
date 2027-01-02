'use client';

import { useState } from 'react';
import type { FinancialHistory } from '@/engine/financial-history';
import { formatDay } from '@/lib/format';
import { changeWords, METRICS, periodName, yearEarlier, type MetricKey } from '@/lib/progress';
import styles from './FilingHistory.module.css';

/**
 * Small charts of what the company reported. They share one selection: pointing at a quarter in any
 * chart shows that quarter in all of them.
 */
export function FilingHistory({
  history,
  metrics,
  since,
}: {
  history: FinancialHistory;
  metrics: MetricKey[];
  since: string | null;
}) {
  const { periods, basis, currency } = history;
  const last = periods.length - 1;
  const [active, setActive] = useState<number | null>(null);
  const shown = active ?? last;
  const earlier = yearEarlier(history, shown);
  const isBefore = (i: number) => since !== null && (periods[i].filed ?? periods[i].end) <= since;
  const split = since !== null && isBefore(0) && !isBefore(last);

  return (
    <>
      <p className={styles.legend}>
        <strong id="filing-period" aria-live="polite">
          {basis === 'quarter' ? 'Quarter' : 'Year'} to {periodName(periods[shown].end)}
        </strong>
        {split && (
          <>
            <span>
              <i data-before="true" aria-hidden="true" /> Public when it was pitched
            </span>
            <span>
              <i aria-hidden="true" /> Reported since
            </span>
          </>
        )}
      </p>
      <div
        className={styles.grid}
        role="group"
        tabIndex={0}
        aria-label={`Reported figures by ${basis}. Use the left and right arrow keys to change the ${basis}.`}
        aria-describedby="filing-period"
        // Lifting a finger also counts as leaving, and the choice has to outlast the tap.
        onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (!move) return;
          e.preventDefault();
          setActive(Math.max(0, Math.min(last, shown + move)));
        }}
      >
        {metrics.map((key) => {
          const { label, read, format } = METRICS[key];
          const values = periods.map(read);
          const known = values.filter((v): v is number => v !== null);
          const max = Math.max(0, ...known);
          const min = Math.min(0, ...known);
          const span = max - min || 1;
          const zero = (max / span) * 100;
          const value = values[shown];
          return (
            <figure key={key} className={styles.chart}>
              <figcaption>
                {label}
                <strong>{value === null ? 'Not reported' : format(value, currency)}</strong>
                {changeWords(key, value, earlier && read(earlier), currency)}
              </figcaption>
              <div className={styles.bars} aria-hidden="true">
                <span className={styles.zero} style={{ top: `${zero}%` }} />
                {values.map((v, i) => (
                  <span
                    key={periods[i].end}
                    className={styles.slot}
                    data-active={active === i}
                    onPointerEnter={() => setActive(i)}
                    onPointerDown={() => setActive(i)}
                  >
                    {v !== null && (
                      <span
                        className={`${styles.bar} ${v >= 0 ? styles.up : styles.under}`}
                        data-before={split && isBefore(i)}
                        style={{
                          top: `${v >= 0 ? zero - (v / span) * 100 : zero}%`,
                          height: `max(2px, ${(Math.abs(v) / span) * 100}%)`,
                        }}
                      />
                    )}
                  </span>
                ))}
              </div>
              <div className={styles.axis} aria-hidden="true">
                <span>{periodName(periods[0].end)}</span>
                <span>{periodName(periods[last].end)}</span>
              </div>
            </figure>
          );
        })}
      </div>
      <details className={styles.details}>
        <summary>Show the numbers</summary>
        <div className="table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{basis === 'quarter' ? 'Quarter' : 'Year'} to</th>
                {metrics.map((key) => (
                  <th key={key} scope="col" className="num">
                    {METRICS[key].label}
                  </th>
                ))}
                <th scope="col">Filed</th>
              </tr>
            </thead>
            <tbody>
              {periods
                .filter((p) => p.filed)
                .reverse()
                .map((p) => (
                  <tr key={p.end}>
                    <td>{formatDay(p.end)}</td>
                    {metrics.map((key) => {
                      const v = METRICS[key].read(p);
                      return (
                        <td key={key} className="num mono">
                          {v === null ? 'n/a' : METRICS[key].format(v, currency)}
                        </td>
                      );
                    })}
                    <td>{formatDay(p.filed!)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
