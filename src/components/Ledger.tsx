import Link from 'next/link';
import { formatDay } from '@/lib/format';
import type { IdeaRow } from '@/lib/ideas';
import { Health, Pct, Side, SignalMeter } from '@/components/ui';
import styles from './Ledger.module.css';

/** The core table of the site: one line per call, readable on a phone. */
export function Ledger({ rows, showAuthor = true }: { rows: IdeaRow[]; showAuthor?: boolean }) {
  return (
    <div className={styles.ledger} role="table" aria-label="Calls">
      <div className={styles.head} role="row">
        <span role="columnheader">Idea</span>
        <span role="columnheader">Side</span>
        <span role="columnheader" className={styles.num}>
          Since entry
        </span>
        <span role="columnheader" className={styles.num}>
          Versus index
        </span>
        <span role="columnheader">SEC checks</span>
        <span role="columnheader">Signal</span>
      </div>
      {rows.map((r) => (
        <div key={r.id} className={styles.row} role="row">
          <div role="cell" className={styles.idea}>
            <Link href={`/stocks/${r.slug}`} className={styles.name}>
              <span className="ticker-badge">{r.ticker}</span>
              <span>{r.name}</span>
            </Link>
            <span className={styles.meta}>
              {showAuthor && r.authorFirm && (
                <>
                  <Link href={`/authors/${r.authorSlug}`}>{r.authorFirm}</Link>,{' '}
                </>
              )}
              {r.direction ? (
                <Link href={`/calls/${r.id}`} aria-label={`Receipt for the ${r.ticker} call of ${formatDay(r.publishedAt)}`}>
                  {formatDay(r.publishedAt)}
                </Link>
              ) : (
                `mentioned ${formatDay(r.publishedAt)}, no clear call`
              )}
              {r.followUps > 0 && `, ${r.followUps} follow-up${r.followUps > 1 ? 's' : ''}`}
            </span>
          </div>
          <div role="cell" className={styles.side}>
            {r.direction ? <Side direction={r.direction} /> : <span className="muted small">Mention</span>}
          </div>
          <div role="cell" className={`${styles.num} ${styles.ret}`}>
            {r.status === 'entry_unverified' && r.returnPct === null ? <span className="muted small">Not scored</span> : r.direction && <Pct value={r.returnPct} />}
          </div>
          <div role="cell" className={`${styles.num} ${styles.alpha}`}>
            {r.alphaPct !== null && (
              <>
                <Pct value={r.alphaPct} />
                <span className={styles.bench}>vs {r.benchmark}</span>
              </>
            )}
          </div>
          <div role="cell" className={styles.checks}>
            {r.direction && <Health value={r.health} />}
          </div>
          <div role="cell" className={styles.signal}>
            {r.direction && <SignalMeter score={r.signal} />}
          </div>
        </div>
      ))}
    </div>
  );
}
