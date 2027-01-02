'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { SimTrade } from '@/engine/simulator';
import { formatDay } from '@/lib/format';
import { Pct, Side } from '@/components/ui';
import styles from './TradeTable.module.css';

const FIRST = 12;
const EXIT_TEXT: Record<SimTrade['exit'], string> = { open: 'Still held', time: 'Time limit', stop: 'Stop hit' };

export function TradeTable({ trades }: { trades: SimTrade[] }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Stock</th>
              <th className="num">Return</th>
              <th className="num">S&amp;P 500</th>
              <th>Author</th>
              <th>In</th>
              <th>Out</th>
            </tr>
          </thead>
          <tbody>
            {(all ? trades : trades.slice(0, FIRST)).map((t) => (
              <tr key={t.callId}>
                <td>
                  <Link href={`/stocks/${t.companySlug}`} className={styles.stock}>
                    <span className="ticker-badge">{t.ticker}</span> <Side direction={t.direction} />
                  </Link>
                </td>
                <td className="num">
                  <Pct value={t.returnPct} />
                </td>
                <td className="num">
                  <Pct value={t.benchmarkPct} />
                </td>
                <td>{t.authorFirm}</td>
                <td className={styles.date}>{formatDay(t.entryDate)}</td>
                <td className={styles.date}>
                  {t.exit === 'open' ? EXIT_TEXT.open : `${formatDay(t.exitDate)}, ${EXIT_TEXT[t.exit].toLowerCase()}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!all && trades.length > FIRST && (
        <button type="button" className={`btn btn-secondary ${styles.more}`} onClick={() => setAll(true)}>
          Show all {trades.length} trades
        </button>
      )}
    </>
  );
}
