'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { ResultsRow } from '@/lib/repository';
import { formatDay } from '@/lib/format';
import { usePro } from '@/context/ProContext';
import { Pct } from '@/components/ui';
import styles from './ResultsList.module.css';

const PAGE = 30;
const SHOW = [
  { id: 'all', label: 'All' },
  { id: 'worse', label: 'Now fails a check' },
  { id: 'better', label: 'Now passes a check' },
  { id: 'mine', label: 'My stocks' },
] as const;
type Show = (typeof SHOW)[number]['id'];

const EMPTY: Record<Show, string> = {
  all: 'No reports in the last months.',
  worse: 'No report pushed a check below its line.',
  better: 'No report pushed a check above its line.',
  mine: 'None of your stocks have reported yet. Add some from any stock page.',
};

export function ResultsList({ rows }: { rows: ResultsRow[] }) {
  const { isHeld } = usePro();
  const [show, setShow] = useState<Show>('all');
  const [shown, setShown] = useState(PAGE);
  const list = rows.filter((r) =>
    show === 'worse' ? r.flipped.some((f) => !f.passes) : show === 'better' ? r.flipped.some((f) => f.passes) : show === 'mine' ? isHeld(r.ticker) : true
  );
  return (
    <>
      <div className="segmented" role="group" aria-label="Show" style={{ marginBottom: 20 }}>
        {SHOW.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={show === s.id}
            onClick={() => {
              setShow(s.id);
              setShown(PAGE);
            }}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className="visually-hidden" role="status">
        {list.length} {list.length === 1 ? 'report' : 'reports'}
      </p>
      {list.length === 0 ? (
        <p className="empty">{EMPTY[show]}</p>
      ) : (
        <ul className={styles.list}>
          {list.slice(0, shown).map((r) => (
            <li key={`${r.ticker}:${r.end}`} className="card">
              <div className={styles.head}>
                <h2>
                  <Link href={`/stocks/${r.slug}#results`}>
                    <span className="ticker-badge">{r.ticker}</span> {r.name}
                  </Link>
                </h2>
                <time dateTime={r.announced}>{formatDay(r.announced)}</time>
              </div>
              <p className={styles.line}>{r.headline}</p>
              <ul className={styles.changes}>
                {r.flipped.map((f) => (
                  <li key={f.label} className={f.passes ? 'up' : 'down'}>
                    {f.passes ? 'Now passes' : 'Now fails'}: {f.label.toLowerCase()}
                  </li>
                ))}
                {r.stockPct !== null && (
                  <li>
                    Around the news the stock moved <Pct value={r.stockPct} />
                    {r.indexPct !== null && (
                      <>
                        , the S&P 500 <Pct value={r.indexPct} />
                      </>
                    )}
                  </li>
                )}
                {r.calls > 0 && (
                  <li className="muted">
                    {r.calls} {r.calls === 1 ? 'call' : 'calls'} on it{r.failing > 0 && `, ${r.failing} with failing checks`}
                  </li>
                )}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {list.length > shown && (
        <button type="button" className="btn btn-secondary" style={{ marginTop: 20 }} onClick={() => setShown(shown + PAGE)}>
          Show more
        </button>
      )}
    </>
  );
}
