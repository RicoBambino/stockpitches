import Link from 'next/link';
import { noteTitle } from '@/engine/events';
import { hasContent, type Preview } from '@/engine/before-results';
import { formatDay } from '@/lib/format';
import { periodName } from '@/lib/progress';
import { Pct } from '@/components/ui';
import styles from './BeforeResults.module.css';

/** Everything worth knowing the week before a report, on one card. */
export function BeforeResults({ name, preview, children }: { name: string; preview: Preview | null; children?: React.ReactNode }) {
  if (!preview || !hasContent(preview)) return null;
  const { on, last, close, said, moves, warnings, dividend } = preview;
  return (
    <section className={`card ${styles.card}`} id="before">
      <h2>Before the results</h2>
      <p>
        {name} should report around <strong>{formatDay(on)}</strong>. That is our estimate from last year’s date, and it can be a week off.
      </p>
      <dl className={styles.list}>
        {last && (
          <div>
            <dt>Last time</dt>
            <dd>
              In the period to {periodName(last.end)}: {last.headline}.
            </dd>
          </div>
        )}
        {close.length > 0 && (
          <div>
            <dt>Close to the line</dt>
            <dd>
              <ul>
                {close.map((c) => (
                  <li key={c.label}>
                    <strong className={c.passes ? 'up' : 'down'}>{c.passes ? 'Passes' : 'Fails'}</strong> {c.label}
                    <span className="muted small">{c.value}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {said.length > 0 && (
          <div>
            <dt>What authors said would happen</dt>
            <dd>
              <ul>
                {said.map((s) => (
                  <li key={s.id}>
                    {s.statement}
                    <span className="muted small">
                      <Link href={`/calls/${s.callId}`}>{s.author}</Link>
                      {s.by && `, by ${formatDay(s.by)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {moves.length > 0 && (
          <div>
            <dt>How the stock took the last reports</dt>
            <dd className={styles.moves}>
              {moves.map((m) => (
                <span key={m.on}>
                  <Pct value={m.stockPct} />
                  <small className="muted">{formatDay(m.on)}</small>
                </span>
              ))}
            </dd>
          </div>
        )}
        {warnings.length > 0 && (
          <div>
            <dt>Warnings since the last report</dt>
            <dd>
              <ul>
                {warnings.slice(0, 3).map((n) => (
                  <li key={n.id}>
                    <a href={n.url} target="_blank" rel="noopener">
                      {noteTitle(name, n)}
                    </a>
                    <span className="muted small">{formatDay(n.filedAt)}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {dividend && (
          <div>
            <dt>The dividend</dt>
            <dd>{dividend}</dd>
          </div>
        )}
      </dl>
      {children}
    </section>
  );
}
