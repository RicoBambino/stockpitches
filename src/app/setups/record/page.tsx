import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { firstBroken, isSealed, recordOf, scoreRows, SEALED_DAYS, type Lock, type ScoredRow } from '@/engine/locks';
import type { SetupId } from '@/engine/setups';
import { Pct, Side, UpgradeNote } from '@/components/ui';
import { getServerEntitlement } from '@/lib/auth';
import { formatDay, SITE_URL } from '@/lib/format';
import { getLocks } from '@/lib/locks';
import { getLiveStore, getSetups } from '@/lib/repository';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Do our own screens work?',
  description:
    'Every week we save our stock screens before anyone knows how they turn out, then score them against the index. Misses stay on the page.',
  alternates: { canonical: `${SITE_URL}/setups/record` },
};

interface Scored {
  lock: Lock;
  rows: ScoredRow[];
}

const titles = () => new Map(getSetups().map((s) => [s.id, s.title]));

function Period({ period, wait }: { period: { avg: number | null; ahead: number; count: number }; wait: string }) {
  if (period.avg === null) return <span className="muted">{wait}</span>;
  return (
    <>
      <Pct value={period.avg} />{' '}
      <small className="muted">
        {period.ahead} of {period.count} ahead
      </small>
    </>
  );
}

function Results({ scored }: { scored: Scored[] }) {
  const names = titles();
  const ids = getSetups()
    .map((s) => s.id)
    .filter((id) => id !== 'battlegrounds');
  return (
    <div className={styles.scroll} role="region" aria-label="Results by screen" tabIndex={0}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Screen</th>
            <th scope="col">Picks</th>
            <th scope="col">After a month</th>
            <th scope="col">After three months</th>
            <th scope="col">All so far</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => {
            const r = recordOf(id, scored);
            return (
              <tr key={id}>
                <th scope="row">
                  <Link href={`/setups#${id}`}>{names.get(id)}</Link>
                </th>
                <td>
                  {r.picks}{' '}
                  <small className="muted">
                    in {r.weeks} {r.weeks === 1 ? 'week' : 'weeks'}
                  </small>
                </td>
                <td>
                  <Period period={r.month} wait="Too early" />
                </td>
                <td>
                  <Period period={r.quarter} wait="Too early" />
                </td>
                <td>{r.soFar === null ? <span className="muted">Too early</span> : <Pct value={r.soFar} />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Rows({ rows }: { rows: ScoredRow[] }) {
  const names = titles();
  const groups = [...new Set(rows.map((r) => r.setup))] as SetupId[];
  return groups.map((id) => (
    <div key={id} className={styles.group}>
      <h3>{names.get(id)}</h3>
      <ul>
        {rows
          .filter((r) => r.setup === id)
          .map((r) => (
            <li key={r.ticker}>
              <Link href={`/stocks/${r.ticker.toLowerCase()}`} className="ticker-badge">
                {r.ticker}
              </Link>
              <Side direction={r.side} />
              {r.result ? <Pct value={r.result.alphaPct} /> : <span className="muted small">Starts at the next open</span>}
            </li>
          ))}
      </ul>
    </div>
  ));
}

function Weeks({ scored, isPro }: { scored: Scored[]; isPro: boolean }) {
  const now = getLiveStore().lastUpdatedAt;
  return [...scored].reverse().map(({ lock, rows }, i) => {
    const sealed = isSealed(lock, now);
    return (
      <details key={lock.no} className={`card ${styles.week}`} open={i === 0}>
        <summary>
          <strong>Week {lock.no}</strong>
          <span className="muted">
            saved {formatDay(lock.lockedAt)}, {rows.length} picks
          </span>
        </summary>
        {sealed && !isPro ? (
          <UpgradeNote>
            This list opens to everyone on{' '}
            {formatDay(new Date(Date.parse(lock.lockedAt) + SEALED_DAYS * 86_400_000).toISOString())}. The code below shows that
            we did not touch it in between.
          </UpgradeNote>
        ) : (
          <Rows rows={rows} />
        )}
        <p className={styles.code}>
          <span className="muted small">Code</span> <code>{lock.code}</code>
        </p>
      </details>
    );
  });
}

async function EntitledWeeks({ scored }: { scored: Scored[] }) {
  const { isPro } = await getServerEntitlement();
  return <Weeks scored={scored} isPro={isPro} />;
}

export default function RecordPage() {
  const store = getLiveStore();
  const locks = getLocks();
  const broken = firstBroken(locks);
  const scored = locks.map((lock) => ({ lock, rows: scoreRows(lock, store.dailyPrices) }));
  const first = locks[0];

  return (
    <div className="container page-shell">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/setups">Setups</Link>
        <span aria-hidden="true">/</span>
        <span>Record</span>
      </nav>
      <header className="page-head">
        <h1>Do our own screens work?</h1>
        <p>
          We score every author, so we score ourselves too. Once a week we save each screen as it stands, before anyone knows how
          it turns out. Misses stay on the page.
        </p>
      </header>

      {first ? (
        <>
          <section className="card">
            <h2>Against the index</h2>
            <p className="muted small">
              {scored.length < 5 && `We saved the first list on ${formatDay(first.lockedAt)}, so this is only the beginning. `}
              Points ahead of or behind the index fund, on average, from the next opening price. A stock can be on the list for
              several weeks, and each week counts.
            </p>
            <Results scored={scored} />
            <p className="muted small">
              “Thesis in trouble” lists calls the filings argue against. If our checks are worth anything, that one should fall
              behind. Battlegrounds are left out, because they have no side to score.
            </p>
          </section>

          <section className="section">
            <div className="section-head">
              <h2>Every week we saved</h2>
            </div>
            <Suspense fallback={<Weeks scored={scored} isPro={false} />}>
              <EntitledWeeks scored={scored} />
            </Suspense>
          </section>

          <section className="section">
            <div className="section-head">
              <h2>How you can check us</h2>
            </div>
            <div className={styles.check}>
              <p>
                Each week gets a code worked out from its list and from the code of the week before. Change one stock in an old
                week and every code after it changes too. We send the newest code in the weekly email, so readers hold copies we
                cannot edit.
              </p>
              <p>
                {broken === null
                  ? 'We ran that check on all the lists when we built this page, and every code fits.'
                  : `Week ${broken} does not fit its code. Do not trust the lists from there on until we explain why under corrections.`}{' '}
                <a href="/setups/record/locks.json" className="text-link">
                  Download the lists and codes
                </a>
              </p>
            </div>
          </section>
        </>
      ) : (
        <p className="card muted">We have not saved a list yet.</p>
      )}
    </div>
  );
}
