import Link from 'next/link';
import type { SetupRow } from '@/engine/setups';
import { Pct, Side, SignalMeter } from '@/components/ui';
import { formatDay } from '@/lib/format';
import styles from './SetupCard.module.css';

export function SetupLine({ row }: { row: SetupRow }) {
  return (
    <li className={styles.line}>
      <div className={styles.what}>
        <Link href={`/stocks/${row.companySlug}`} className={styles.name}>
          <span className="ticker-badge">{row.ticker}</span>
          {row.companyName}
        </Link>
        <p>{row.why}</p>
        <p className="muted small">
          <Side direction={row.direction} /> from {row.authors.map((a) => a.firm).join(' and ')}
          {row.authors.length === 1 && row.entryDate && `, scored since ${formatDay(row.entryDate)}`}
        </p>
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>Versus index</dt>
          <dd>
            <Pct value={row.alphaPct} />
          </dd>
        </div>
        <div>
          <dt>Signal</dt>
          <dd>
            <SignalMeter score={row.signal} />
          </dd>
        </div>
      </dl>
    </li>
  );
}

export function SetupList({ rows }: { rows: SetupRow[] }) {
  return (
    <ul className={styles.list}>
      {rows.map((r) => (
        <SetupLine key={`${r.ticker}${r.authors[0]?.slug}${r.direction}`} row={r} />
      ))}
    </ul>
  );
}
