import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAllAuthors, getAuthorBySlug, getCallsForAuthor, getLiveStore, getOlderForAuthor, getPitchesForAuthor, getSaid, getTrackRecord } from '@/lib/repository';
import { DEFAULT_RULES, simulate } from '@/engine/simulator';
import { toIdeaRow } from '@/lib/ideas';
import { formatDay, SITE_URL, withReferralUtm } from '@/lib/format';
import { MIN_CALLS_TO_RANK } from '@/engine/track-record';
import { CLAIM_LABELS, claimLabel } from '@/components/AuthorSaid';
import { AuthorWord } from '@/components/AuthorWord';
import { CopyBadge } from '@/components/CopyBadge';
import { getAuthorVoice } from '@/lib/author-voice';
import { FollowAuthor } from '@/components/FollowAuthor';
import { Ledger } from '@/components/Ledger';
import { LineChart } from '@/components/LineChart';
import { OlderCalls } from '@/components/OlderCalls';
import { Pct } from '@/components/ui';
import styles from './page.module.css';

// Every known page is built ahead of time, so there is no loading state to stream.
export const instant = false;

export function generateStaticParams() {
  return getAllAuthors().map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const author = getAuthorBySlug((await params).slug);
  if (!author) return { title: 'Author not found' };
  const r = getTrackRecord(author.id);
  return {
    title: `${author.firm} track record`,
    description: r.scoredCalls
      ? `${author.firm}: ${r.scoredCalls} scored stock ${r.scoredCalls === 1 ? 'call' : 'calls'}, ${r.avgAlphaPct! > 0 ? '+' : ''}${r.avgAlphaPct} points against the index on average. Every call, including the losers.`
      : `Stocks discussed by ${author.firm}, with links to the original posts.`,
    alternates: {
      canonical: `${SITE_URL}/authors/${author.slug}`,
      types: { 'application/rss+xml': `${SITE_URL}/authors/${author.slug}/feed.xml` },
    },
  };
}

export default async function AuthorPage({ params }: { params: Promise<{ slug: string }> }) {
  const author = getAuthorBySlug((await params).slug);
  if (!author) notFound();

  const record = getTrackRecord(author.id);
  const calls = getCallsForAuthor(author.id);
  // A call already listed above with its own result is not repeated further down.
  const listed = new Set(calls.filter((c) => c.early).map((c) => c.id));
  const older = getOlderForAuthor(author.slug).filter((o) => !listed.has(o.id));
  const voice = await getAuthorVoice(author.slug);
  // Calls the author has something to say about, the latest first.
  const answered = calls
    .map((call) => ({ call, notes: voice.notes.filter((n) => n.callId === call.id && n.kind !== 'claim') }))
    .filter((a) => a.notes.length > 0)
    .sort((a, b) => b.notes[0].toldOn.localeCompare(a.notes[0].toldOn));
  const mentions = getPitchesForAuthor(author.id)
    .filter((p) => p.classification?.kind === 'coverage')
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const store = getLiveStore();
  // Settled claims first, then the ones with the nearest date.
  const said = calls
    .flatMap((call) => getSaid(call).map((claim) => ({ call, claim })))
    .sort(
      (a, b) =>
        Number(a.claim.status === 'unresolved') - Number(b.claim.status === 'unresolved') ||
        (a.claim.deadlineDate ?? '9999').localeCompare(b.claim.deadlineDate ?? '9999')
    );
  const settled = said.filter((s) => s.claim.status !== 'unresolved');
  const held = settled.filter((s) => s.claim.status === 'on_track' || s.claim.status === 'achieved');
  const { summary, curve } = simulate(calls, store.dailyPrices, { ...DEFAULT_RULES, direction: 'both' });

  return (
    <div className="container page-shell">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/authors">Scoreboard</Link>
        <span aria-hidden="true">/</span>
        <span>{author.firm}</span>
      </nav>
      <header className={styles.top}>
        <div>
          <h1 className="display">{author.firm}</h1>
          {voice.verified && <p className="pill pill-emerald">The author answers here</p>}
          <p>{author.bio}</p>
        </div>
        <div className={styles.actions}>
          <FollowAuthor slug={author.slug} firm={author.firm} />
          <a href={withReferralUtm(author.websiteUrl)} target="_blank" rel="noopener" className="btn btn-secondary">
            Read their work
          </a>
          <Link href={`/authors/compare?authors=${author.slug}`} className="btn btn-ghost">
            Compare
          </Link>
          <a href={`/authors/${author.slug}/feed.xml`} className="btn btn-ghost">
            RSS
          </a>
        </div>
      </header>

      {record.scoredCalls > 0 && (
        <>
          <dl className={`figures ${styles.figures}`}>
            <div>
              <dt>Average versus index</dt>
              <dd>
                <Pct value={record.avgAlphaPct} />
                <small>per call</small>
              </dd>
            </div>
            <div>
              <dt>Beat the index</dt>
              <dd>
                {Math.round(record.hitRatePct!)}%
                <small>
                  likely {record.hitRateLowPct}% to {record.hitRateHighPct}%
                </small>
              </dd>
            </div>
            <div>
              <dt>Scored calls</dt>
              <dd>
                {record.scoredCalls}
                <small>{record.unscoredCalls ? `${record.unscoredCalls} not scored` : 'all scored'}</small>
              </dd>
            </div>
            <div>
              <dt>Best call</dt>
              <dd>
                {record.best!.ticker}
                <small>
                  <Pct value={record.best!.alphaPct} digits={0} />
                </small>
              </dd>
            </div>
            {record.scoredCalls > 1 && (
              <div>
                <dt>Worst call</dt>
                <dd>
                  {record.worst!.ticker}
                  <small>
                    <Pct value={record.worst!.alphaPct} digits={0} />
                  </small>
                </dd>
              </div>
            )}
          </dl>
          {record.scoredCalls < MIN_CALLS_TO_RANK && (
            <p className={styles.early}>
              {record.scoredCalls === 1 ? 'One call is' : `${record.scoredCalls} calls are`} too few to judge anyone. Treat these numbers as a start,
              not a verdict.
            </p>
          )}
        </>
      )}

      {summary && curve.length > 1 && (
        <section className={`card ${styles.chart}`}>
          <h2>
            $1,000 in each call since {formatDay(summary.from)}: <Pct value={summary.returnPct} />, against{' '}
            <Pct value={summary.benchmarkPct} /> for the S&amp;P 500
          </h2>
          <LineChart
            label={`Return of following ${author.firm} compared with the S&P 500`}
            dates={curve.map((c) => c.date)}
            series={[
              { label: `Following ${author.firm}`, color: 'var(--series-1)', values: curve.map((c) => c.strategyPct) },
              { label: 'Same dollars in the S&P 500', color: 'var(--series-2)', values: curve.map((c) => c.benchmarkPct) },
            ]}
            height={280}
          />
        </section>
      )}

      {calls.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>{older.length ? 'Recent calls' : 'Every call'}</h2>
          </div>
          <Ledger rows={calls.map(toIdeaRow)} showAuthor={false} />
        </section>
      )}

      <OlderCalls calls={older} newer={new Set(calls.map((c) => c.id))} />

      {answered.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>From the author</h2>
            <p>Added by {author.firm} themselves. None of it counts in the record.</p>
          </div>
          <ul className={styles.answers}>
            {answered.slice(0, 10).map(({ call, notes }) => (
              <li key={call.id}>
                <Link href={`/calls/${call.id}`} className="ticker-badge">
                  {call.ticker}
                </Link>
                <AuthorWord notes={notes} direction={call.direction} firm={author.firm} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {said.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>What they said would happen</h2>
            <p>
              {settled.length
                ? `${held.length} of ${settled.length} ${settled.length === 1 ? 'claim' : 'claims'} we can test today ${held.length === 1 ? 'holds' : 'hold'} up in the filings.`
                : 'None of these can be tested yet.'}
            </p>
          </div>
          <ul className={styles.said}>
            {said.slice(0, 10).map(({ call, claim }) => (
              <li key={claim.id}>
                <Link href={`/calls/${call.id}`} className="ticker-badge">
                  {call.ticker}
                </Link>
                <div>
                  {claim.statement}
                  <p className="muted small">{claim.latestEvidenceSummary}</p>
                </div>
                <strong className={`small ${CLAIM_LABELS[claim.status].tone}`}>{claimLabel(claim)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      {mentions.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Other posts</h2>
            <p>Roundups, updates and commentary. These never count for or against the author.</p>
          </div>
          <ul className={styles.mentions}>
            {mentions.slice(0, 12).map((p) => (
              <li key={p.id}>
                <Link href={`/stocks/${p.companyTicker.toLowerCase()}`} className="ticker-badge">
                  {p.companyTicker}
                </Link>
                <a href={withReferralUtm(p.canonicalUrl)} target="_blank" rel="noopener">
                  {p.title}
                </a>
                <span className="muted small">{formatDay(p.publishedAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`section ${styles.owner}`}>
        <h2 className="display">Is this your work?</h2>
        <p>
          Reply to a call, tell readers when you sold, and say which of your claims came true. It is free and never changes a score.
        </p>
        <p>
          <Link href={`/authors/desk?author=${author.slug}`} className="btn btn-primary">
            Add your words
          </Link>
        </p>
        <p className="muted small">
          To correct a call or have your posts removed, write to{' '}
          <a href="mailto:editorial@stockpitches.com" className="text-link">
            editorial@stockpitches.com
          </a>{' '}
          from your publication’s address.
        </p>
        {record.scoredCalls > 0 && <CopyBadge slug={author.slug} firm={author.firm} siteUrl={SITE_URL} />}
      </section>
    </div>
  );
}
