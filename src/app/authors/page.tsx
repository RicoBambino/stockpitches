import type { Metadata } from 'next';
import Link from 'next/link';
import { getAllAuthors, getTrackRecord } from '@/lib/repository';
import { MIN_CALLS_TO_RANK } from '@/engine/track-record';
import { describeStyles, SITE_URL } from '@/lib/format';
import { HitRate, Pct } from '@/components/ui';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Author scoreboard',
  description:
    'How independent stock writers have really done: every public call measured against the index, with honest ranges for small samples.',
  alternates: { canonical: `${SITE_URL}/authors` },
};

export default function AuthorsPage() {
  const all = getAllAuthors().map((author) => ({ author, record: getTrackRecord(author.id) }));
  const ranked = all
    .filter(({ record }) => record.scoredCalls >= MIN_CALLS_TO_RANK)
    .sort((a, b) => b.record.skillScore! - a.record.skillScore!);
  const early = all
    .filter(({ record }) => record.scoredCalls < MIN_CALLS_TO_RANK && record.openCalls > 0)
    .sort((a, b) => b.record.openCalls - a.record.openCalls);
  const commentary = all.filter(({ record }) => record.openCalls === 0 && record.coveragePosts > 0);

  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>Scoreboard</h1>
        <p>
          Every author is judged on their own public calls, measured against the index from the next market open. Nobody
          pays to appear here, and losing calls are never removed.{' '}
          <Link href="/authors/compare" className="text-link">
            Compare two or three
          </Link>
        </p>
      </header>

      <div className="table-card">
        <table className={`data-table ${styles.board}`}>
          <thead>
            <tr>
              <th className="num">Rank</th>
              <th>Author</th>
              <th className="num">Average</th>
              <th>Beat the index</th>
              <th className="num">Scored calls</th>
              <th className="num">Median</th>
              <th>Best and worst</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map(({ author, record }, i) => (
              <tr key={author.id}>
                <td className="num mono muted">{i + 1}</td>
                <td>
                  <Link href={`/authors/${author.slug}`} className={styles.name}>
                    {author.firm}
                  </Link>
                  <div className="muted small">{describeStyles(author.focusStyles)}</div>
                </td>
                <td className="num">
                  <Pct value={record.avgAlphaPct} />
                </td>
                <td>
                  <HitRate record={record} />
                </td>
                <td className="num mono">{record.scoredCalls}</td>
                <td className="num">
                  <Pct value={record.medianAlphaPct} />
                </td>
                <td className={styles.extremes}>
                  <Link href={`/stocks/${record.best!.slug}`}>{record.best!.ticker}</Link> <Pct value={record.best!.alphaPct} digits={0} />
                  <br />
                  <Link href={`/stocks/${record.worst!.slug}`}>{record.worst!.ticker}</Link> <Pct value={record.worst!.alphaPct} digits={0} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={`muted small ${styles.legend}`}>
        Results are points ahead of or behind the index. The pale band is the range the true hit rate probably sits in. It
        is wide because these are small samples. Ranks use the average pulled toward zero when there are few calls. Records go back to January 2024
        where older posts are public.{' '}
        <Link href="/methodology" className="text-link">
          How scoring works
        </Link>
      </p>

      <section className="section">
        <div className="section-head">
          <h2>Too early to rank</h2>
          <p>Fewer than {MIN_CALLS_TO_RANK} scored calls. One good pick is not a track record.</p>
        </div>
        <ul className={styles.early}>
          {early.map(({ author, record }) => (
            <li key={author.id}>
              <Link href={`/authors/${author.slug}`}>
                <strong>{author.firm}</strong>
                <span className="muted small">
                  {record.openCalls} {record.openCalls === 1 ? 'call' : 'calls'}
                </span>
                {record.avgAlphaPct !== null ? <Pct value={record.avgAlphaPct} /> : <span className="muted small">Not scored</span>}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {commentary.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Read, but not scored</h2>
            <p>
              These writers discuss stocks without taking a clear side, so a score would be unfair:{' '}
              {commentary.map(({ author }, i) => (
                <span key={author.id}>
                  {i > 0 && ', '}
                  <Link href={`/authors/${author.slug}`} className="text-link">
                    {author.firm}
                  </Link>
                </span>
              ))}
              .
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
