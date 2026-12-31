import type { Metadata } from 'next';
import Link from 'next/link';
import { AgingChart } from '@/components/AgingChart';
import { Ledger } from '@/components/Ledger';
import { Pct } from '@/components/ui';
import { agingCurve, DELAYS, HOLD_SESSIONS, lateBuyers, type AgingCurve, type LateBuyer } from '@/engine/aging';
import { SITE_URL } from '@/lib/format';
import { toIdeaRow } from '@/lib/ideas';
import { getCallPaths, getCalls } from '@/lib/repository';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Is it too late to act on a stock pitch?',
  description:
    'What happened to readers who bought a week, two weeks or a month after a stock pitch was published, compared with buying the next morning.',
  alternates: { canonical: `${SITE_URL}/timing` },
};

const WHEN: Record<number, string> = {
  0: 'The next morning',
  5: 'A week later',
  10: 'Two weeks later',
  21: 'A month later',
  42: 'Two months later',
};
const PERIODS = [
  { label: '1 month', sessions: 21 },
  { label: '3 months', sessions: 63 },
  { label: '6 months', sessions: 126 },
];
/** Points of difference that a sample this small cannot tell from chance. */
const NO_DIFFERENCE = 3;
/** Below this many calls a line says more about one stock than about calls. */
const MIN_CALLS = 10;

const points = (v: number) => `${Math.abs(Math.round(v * 10) / 10)} points`;

function verdict(onTime: LateBuyer, late: LateBuyer): string {
  const gap = late.middlePct - onTime.middlePct;
  if (gap < -NO_DIFFERENCE) return `Waiting a month has cost about ${points(gap)}`;
  if (gap > NO_DIFFERENCE) return `Waiting a month has helped by about ${points(gap)}`;
  return 'Waiting a month has made little difference';
}

/** Every row shares one scale, so the bars can be compared by eye. */
function Range({ row, limit }: { row: LateBuyer; limit: number }) {
  const at = (v: number) => `${50 + (Math.max(-limit, Math.min(limit, v)) / limit) * 50}%`;
  return (
    <span className={styles.range} aria-hidden="true">
      <i className={styles.zero} />
      <i className={styles.band} style={{ left: at(row.lowPct), right: `calc(100% - ${at(row.highPct)})` }} />
      <i className={styles.dot} style={{ left: at(row.middlePct) }} />
    </span>
  );
}

export default function TimingPage() {
  const paths = getCallPaths();
  // The same calls in every row. Otherwise a late row would hold older calls, not later buyers.
  const settled = paths.filter((p) => p.stock.length > Math.max(...DELAYS) + HOLD_SESSIONS);
  const rows = lateBuyers(settled);
  const onTime = rows.find((r) => r.delay === 0);
  const late = rows.find((r) => r.delay === 21);
  const limit = Math.ceil(Math.max(...rows.flatMap((r) => [Math.abs(r.lowPct), Math.abs(r.highPct)])) / 5) * 5;
  const curves = PERIODS.flatMap(({ label, sessions }): (AgingCurve & { label: string })[] => {
    const curve = agingCurve(paths, sessions);
    return curve && curve.calls >= MIN_CALLS ? [{ label, ...curve }] : [];
  });
  const newest = getCalls()
    .filter((c) => c.entryDate !== null)
    .slice(0, 10);

  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>Is it too late?</h1>
        <p>
          You rarely read a pitch on the day it is published. Here is what happened to people who bought later, measured on every
          call we could verify, long and short.
        </p>
      </header>

      {onTime && late && settled.length >= MIN_CALLS ? (
        <section className="card">
          <h2 className={styles.verdict}>{verdict(onTime, late)}.</h2>
          <p className={styles.lead}>
            {settled.length} calls are old enough to compare. Against its index, the middle one made{' '}
            <Pct value={onTime.middlePct} /> in a month for those who bought the next morning, and <Pct value={late.middlePct} />{' '}
            in a month for those who bought a month later.
          </p>
          <div className="table-card">
            <table className={`data-table ${styles.table}`}>
              <thead>
                <tr>
                  <th scope="col">Bought</th>
                  <th scope="col" className="num">
                    Middle result
                  </th>
                  <th scope="col" className={styles.wide}>
                    Middle half of results
                  </th>
                  <th scope="col" className="num">
                    Beat the index
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.delay}>
                    <td>{WHEN[r.delay]}</td>
                    <td className="num">
                      <Pct value={r.middlePct} />
                    </td>
                    <td className={styles.wide}>
                      <Range row={r} limit={limit} />
                      <span className="visually-hidden">
                        from {r.lowPct}% to {r.highPct}%
                      </span>
                      <span className={`mono ${styles.span}`} aria-hidden="true">
                        {r.lowPct}% to {r.highPct}%
                      </span>
                    </td>
                    <td className="num mono">{r.aheadPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">
            Each row follows the same {settled.length} calls for one month ({HOLD_SESSIONS} trading days) after buying. Results
            are against the call’s index, and a short counts as a win when the stock falls behind it. This is a small sample from
            one year, so treat differences of a few points as noise.
          </p>
        </section>
      ) : (
        <div className="empty">Not enough calls are old enough to compare yet.</div>
      )}

      {curves.length > 0 && (
        <section className="section">
          <div className="section-head">
            <div>
              <h2>How calls move as they age</h2>
              <p>Results against the index, day by day. The same calls are followed from start to finish.</p>
            </div>
          </div>
          <AgingChart curves={curves} />
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <div>
            <h2>The newest calls, and how far they have moved</h2>
            <p>If the price has barely changed, you are not late.</p>
          </div>
          <Link href="/setups" className="text-link">
            See calls below the author’s price
          </Link>
        </div>
        <Ledger rows={newest.map(toIdeaRow)} />
      </section>
    </div>
  );
}
