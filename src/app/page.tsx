import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  getAllAuthors,
  getCalls,
  getEvents,
  getLiveStore,
  getLeadingReview,
  getSetups,
  getTaxonomyFacets,
  getTrackRecord,
} from '@/lib/repository';
import { getEveryCallStudy, getIdeaRows } from '@/lib/ideas';
import { formatDay, SITE_URL, inPoints } from '@/lib/format';
import { freeCutoff, visibleEvents } from '@/lib/signals';
import { MIN_CALLS_TO_RANK } from '@/engine/track-record';
import { yearHeadline } from '@/engine/year-review';
import { EventFeed } from '@/components/EventFeed';
import { IdeaExplorer } from '@/components/IdeaExplorer';
import { Ledger } from '@/components/Ledger';
import { LineChart } from '@/components/LineChart';
import { NewsletterBox } from '@/components/NewsletterBox';
import { ReplayInvite } from '@/components/ReplayInvite';
import { SetupLine } from '@/components/SetupCard';
import { HitRate, Pct } from '@/components/ui';
import styles from './page.module.css';

export const metadata: Metadata = {
  alternates: { canonical: SITE_URL, types: { 'application/rss+xml': `${SITE_URL}/feed.xml` } },
};

export default function HomePage() {
  const store = getLiveStore();
  const { summary, curve } = getEveryCallStudy();
  const calls = getCalls();
  const rows = getIdeaRows();
  const setups = getSetups().filter((s) => s.rows.length);
  const ranked = getAllAuthors()
    .map((a) => ({ author: a, record: getTrackRecord(a.id) }))
    .filter(({ record }) => record.scoredCalls >= MIN_CALLS_TO_RANK)
    .sort((a, b) => b.record.skillScore! - a.record.skillScore!);
  const spread = ranked.length > 5 ? [...ranked.slice(0, 3), ...ranked.slice(-2)] : ranked;
  const review = getLeadingReview();
  const sources = new Set(calls.map((c) => c.authorId)).size;

  return (
    <>
      <section className={`container ${styles.hero}`}>
        <div className={styles.pitch}>
          <h1 className="display">Every stock pitch, scored.</h1>
          <p>
            Newsletters tell you what to buy. Few come back to say how it went. We time-stamp each public pitch, measure it
            against the index from the next market open, and check it against the SEC filings that follow.
          </p>
          <div className={styles.actions}>
            <Link href="#ideas" className="btn btn-primary">
              See the ideas
            </Link>
            <Link href="/start" className="btn btn-secondary">
              Check the stocks I own
            </Link>
          </div>
          <dl className="figures">
            <div>
              <dt>Calls tracked</dt>
              <dd>{calls.length}</dd>
            </div>
            <div>
              <dt>Authors</dt>
              <dd>{sources}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{formatDay(store.lastUpdatedAt).replace(/, \d{4}$/, '')}</dd>
            </div>
          </dl>
        </div>
        {summary && (
          <div className={`card ${styles.study}`}>
            <h2>
              $1,000 in every long call would be{' '}
              <span className={summary.beatPct >= 0 ? 'up' : 'down'}>
                {inPoints(summary.beatPct)} {summary.beatPct >= 0 ? 'ahead of' : 'behind'}
              </span>{' '}
              the S&amp;P 500
            </h2>
            <LineChart
              label="Total return of every long call compared with the same money in the S&P 500"
              dates={curve.map((c) => c.date)}
              series={[
                { label: `All ${summary.count} long calls`, color: 'var(--series-1)', values: curve.map((c) => c.strategyPct) },
                { label: 'Same dollars in the S&P 500', color: 'var(--series-2)', values: curve.map((c) => c.benchmarkPct) },
              ]}
              height={250}
            />
            <p className="small muted">
              Bought at the open after each pitch and still held, after 0.1% trading costs. Following everyone is not the
              edge. <Link href="/simulator" className="text-link">Test your own rules</Link>
            </p>
          </div>
        )}
      </section>

      <div className="container">
        <section className={`section ${styles.split}`}>
          <div>
            <div className="section-head">
              <h2>What just changed</h2>
              <Link href="/signals" className="text-link">
                All signals
              </Link>
            </div>
            <EventFeed events={visibleEvents(getEvents(), false, freeCutoff(store.lastUpdatedAt)).slice(0, 7)} compact />
          </div>
          <div>
            <div className="section-head">
              <h2>Setups worth a look</h2>
              <Link href="/setups" className="text-link">
                All setups
              </Link>
            </div>
            <div className={styles.setups}>
              {setups.slice(0, 3).map((s) => (
                <div key={s.id}>
                  <p className={styles.question}>
                    <Link href={`/setups#${s.id}`}>{s.question}</Link>
                    <span className="mono muted small"> {s.rows.length}</span>
                  </p>
                  <ul>
                    <SetupLine row={s.rows[0]} />
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <ReplayInvite />

        <section className="section">
          <div className="section-head">
            <h2>Who has been right?</h2>
            <Link href="/authors" className="text-link">
              Full scoreboard
            </Link>
            <p>
              Ranked by results against the index, pulled toward zero when there are only a few calls. The band shows how
              uncertain each hit rate still is.
            </p>
          </div>
          <div className={styles.scores}>
            {spread.map(({ author, record }) => (
              <Link key={author.id} href={`/authors/${author.slug}`} className={styles.score}>
                <strong>{author.firm}</strong>
                <span className="muted small">{record.scoredCalls} scored calls</span>
                <span className={styles.scoreHit}>
                  <HitRate record={record} />
                </span>
                <span className={styles.scoreAlpha}>
                  <Pct value={record.avgAlphaPct} /> <span className="muted small">per call</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        {review && (
          <Link href={`/review/${review.year}`} className={styles.year}>
            <span className="display">{review.year}</span>
            <span>
              <strong>{yearHeadline(review)}.</strong>
              <span className="muted">
                {review.calls} calls by {review.authors} authors. See the best, the worst, and what separated them.
              </span>
            </span>
            <span className="text-link">Year in review</span>
          </Link>
        )}

        <section className="section" id="ideas" style={{ scrollMarginTop: 70 }}>
          <div className="section-head">
            <h2>All ideas</h2>
            <p>
              One line per author and stock. Follow-up posts count as updates, so nobody earns credit twice for the same
              idea.
            </p>
          </div>
          <Suspense fallback={<Ledger rows={rows.filter((r) => r.direction).slice(0, 15)} />}>
            <IdeaExplorer rows={rows} sectors={getTaxonomyFacets().sectors} />
          </Suspense>
        </section>

        <div className="section">
          <NewsletterBox />
        </div>
      </div>
    </>
  );
}
