'use client';

import Link from 'next/link';
import { usePro } from '@/context/ProContext';
import { formatUsdCompact } from '@/lib/format';
import { MARKET_ALERT_USD } from '@/lib/inbox';
import styles from './MarketSwitch.module.css';

/** Off until the reader asks: these stocks are not on anybody's list. */
export function MarketSwitch() {
  const { portfolio, ready, isPro, setMarketInsiders } = usePro();
  const on = portfolio.marketInsiders;
  return (
    <div className={styles.row}>
      <label className={styles.switch}>
        <input type="checkbox" checked={on} disabled={!ready} onChange={(e) => setMarketInsiders(e.target.checked)} />
        <span>
          <strong>Tell me when insiders buy together</strong>
          <span className="muted small">Any US stock where three or more bought at least {formatUsdCompact(MARKET_ALERT_USD)} within a month.</span>
        </span>
      </label>
      <p className="muted small" role="status">
        {on && (
          <>
            On. They show up in{' '}
            <Link href="/portfolio/inbox" className="text-link">
              your inbox
            </Link>
            {isPro ? ' and in your alert emails.' : ' a week later on the free plan, and the same day with Pro.'}
          </>
        )}
      </p>
    </div>
  );
}
