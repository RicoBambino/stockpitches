import Link from 'next/link';
import { Pct, Side } from '@/components/ui';
import type { OlderCall } from '@/engine/older';
import { formatDay, withReferralUtm } from '@/lib/format';
import styles from './OlderCalls.module.css';

const OPEN_ROWS = 8;

function Rows({ calls }: { calls: OlderCall[] }) {
  return (
    <ul className={styles.rows}>
      {calls.map((o) => (
        <li key={o.id}>
          <Link href={`/stocks/${o.ticker.toLowerCase()}`} className="ticker-badge">
            {o.ticker}
          </Link>
          <div>
            <a href={withReferralUtm(o.url)} target="_blank" rel="noopener">
              {o.title}
            </a>
            <span className="muted small">
              {formatDay(o.at)}
              {o.paid && ', for paying readers'}
            </span>
          </div>
          <Side direction={o.side} />
          <span className={styles.result}>
            {o.result ? (
              <>
                <Pct value={o.result.alphaPct} />
                <small>vs {o.result.benchmark}</small>
              </>
            ) : (
              <span className="muted small">No price</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Calls an author made before our feeds began. `newer` are the ids of calls already listed on the page. */
export function OlderCalls({ calls, newer }: { calls: OlderCall[]; newer: Set<string> }) {
  if (!calls.length) return null;
  const unpriced = calls.filter((o) => !o.result).length;
  const repeated = calls.filter((o) => o.result && newer.has(o.id)).length;
  return (
    <section className="section" id="older">
      <div className="section-head">
        <h2>Older calls</h2>
        <p>
          Posts from before we started following this author, back to January 2024. We read the headlines and noted the side
          before looking up any price. They count in the record above.
          {unpriced > 0 &&
            ` ${unpriced === 1 ? 'One has' : `${unpriced} have`} no price today, mostly because the company was bought or left the market, so ${unpriced === 1 ? 'it does' : 'they do'} not count.`}
          {repeated > 0 && ' Where an author wrote about the same stock twice, the first post is the one that counts.'}
        </p>
      </div>
      <Rows calls={calls.slice(0, OPEN_ROWS)} />
      {calls.length > OPEN_ROWS && (
        <details className={styles.more}>
          <summary>Show the other {calls.length - OPEN_ROWS}</summary>
          <Rows calls={calls.slice(OPEN_ROWS)} />
        </details>
      )}
    </section>
  );
}
