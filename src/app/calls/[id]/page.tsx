import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { HORIZONS, MIN_SESSIONS_TO_SCORE } from '@/engine/calls';
import { formatCurrency, formatDay, formatSignedPct, SITE_URL, withReferralUtm } from '@/lib/format';
import { receiptSummary, receiptTitle, verdict } from '@/lib/receipt';
import { claimsOf, isSettled } from '@/engine/case';
import { getCallById, getCalls, getLiveStore, getSaid, getTrackRecord } from '@/lib/repository';
import { chartRange } from '@/lib/series';
import { SaidByAuthor } from '@/components/AuthorSaid';
import { AuthorWord } from '@/components/AuthorWord';
import { notesFor } from '@/lib/author-desk';
import { getAuthorVoice } from '@/lib/author-voice';
import { FollowCase } from '@/components/FollowCase';
import { LineChart } from '@/components/LineChart';
import { ShareCard } from '@/components/ShareCard';
import { Health, HitRate, Pct, Side } from '@/components/ui';
import styles from './page.module.css';

// Every call is built ahead of time, so there is no loading state to stream.
export const instant = false;

export function generateStaticParams() {
  return getCalls().map((c) => ({ id: c.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const call = getCallById((await params).id);
  if (!call) return { title: 'Call not found' };
  const title = receiptTitle(call);
  const description = receiptSummary(call);
  const url = `${SITE_URL}/calls/${call.id}`;
  const images = [{ url: `${url}/card`, width: 1200, height: 630, alt: `${title}: ${verdict(call)}` }];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'article', images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export default async function CallPage({ params }: { params: Promise<{ id: string }> }) {
  const call = getCallById((await params).id);
  if (!call) notFound();
  const range = call.entryDate ? chartRange(call.ticker, call.benchmarkTicker, call.entryDate) : null;
  const record = getTrackRecord(call.authorId);
  const others = getCalls().filter((c) => c.companyId === call.companyId && c.id !== call.id);
  const said = getSaid(call);
  const claims = claimsOf(call, getLiveStore().claims);
  const notes = notesFor(await getAuthorVoice(call.authorSlug), call.id);
  const reached = HORIZONS.filter((h) => call.horizons[h.key]);

  const steps: { title: string; detail: React.ReactNode }[] = [
    {
      title: `Published ${formatDay(call.publishedAt)}`,
      detail: (
        <a href={withReferralUtm(call.sourceUrl)} target="_blank" rel="noopener" className="text-link">
          {call.headline}
        </a>
      ),
    },
    call.entryPrice !== null
      ? {
          title: `In at ${formatCurrency(call.entryPrice)}`,
          detail: `The first price of the next session, ${formatDay(call.entryDate!)}. Nobody could have traded earlier.`,
        }
      : call.early
        ? {
            title: `In on ${formatDay(call.early.entryDate)}`,
            detail: `At the first price of that session. Up to ${formatDay(call.early.lastDate)} the call made ${formatSignedPct(call.early.returnPct)}. Our chart does not reach back that far.`,
          }
        : {
          title: 'No confirmed entry',
          detail: 'It was published before our price history begins, so we list it and leave it out of the record.',
        },
    ...(call.lastDate
      ? [
          {
            title: call.status === 'too_new' ? 'Too new to score' : `Now at ${formatCurrency(call.lastPrice!)}`,
            detail:
              call.status === 'too_new'
                ? `Calls count after ${MIN_SESSIONS_TO_SCORE} trading days. This one is at ${call.sessionsOpen}.`
                : `The close on ${formatDay(call.lastDate)}, after ${call.sessionsOpen} trading days. The call is still open and the score keeps moving.`,
          },
        ]
      : []),
  ];

  return (
    <div className="container page-shell">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href={`/stocks/${call.companySlug}`}>{call.ticker}</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/authors/${call.authorSlug}`}>{call.authorFirm}</Link>
        <span aria-hidden="true">/</span>
        <span>Receipt</span>
      </nav>

      <header className={styles.head}>
        <p className={styles.who}>
          <Side direction={call.direction} />
          <span>
            <Link href={`/authors/${call.authorSlug}`}>{call.authorFirm}</Link> {call.direction === 'short' ? 'against' : 'on'}{' '}
            <Link href={`/stocks/${call.companySlug}`}>{call.companyName}</Link>
          </span>
        </p>
        <h1 className="display">{verdict(call)}</h1>
        {call.returnPct !== null && (
          <dl className="figures">
            <div>
              <dt>The call made</dt>
              <dd>
                <Pct value={call.returnPct} />
                {call.direction === 'short' && <small>a short gains when the price falls</small>}
              </dd>
            </div>
            <div>
              <dt>{call.benchmarkTicker} made</dt>
              <dd>
                <Pct value={call.benchmarkPct} />
              </dd>
            </div>
            <div>
              <dt>Best and worst point</dt>
              <dd>
                <Pct value={call.bestPct} digits={0} /> <Pct value={call.worstPct} digits={0} />
              </dd>
            </div>
            <div>
              <dt>SEC checks</dt>
              <dd className={styles.checks}>
                <Health value={call.health} />
              </dd>
            </div>
          </dl>
        )}
      </header>

      <div className={styles.grid}>
        <div className={styles.main}>
          {range && (
            <section className="card">
              <h2>
                {call.ticker} and {call.benchmarkTicker} since the call
              </h2>
              <LineChart
                label={`Percent change of ${call.ticker} and ${call.benchmarkTicker} since the call`}
                dates={range.dates}
                series={[
                  { label: call.ticker, color: 'var(--series-1)', values: range.stock },
                  { label: call.benchmarkTicker, color: 'var(--series-2)', values: range.benchmark },
                ]}
              />
            </section>
          )}

          {notes.some((n) => n.kind !== 'claim') && (
            <section className="card">
              <h2>From the author</h2>
              <AuthorWord notes={notes} direction={call.direction} firm={call.authorFirm} />
            </section>
          )}

          {(said.length > 0 || call.targets.length > 0 || call.exits.length > 0) && (
            <section className="card">
              <h2>What {call.authorFirm} said</h2>
              <SaidByAuthor call={call} claims={said} notes={notes} showWho={false} />
            </section>
          )}

          <section className="card">
            <h2>How we got there</h2>
            <ol className={styles.steps}>
              {steps.map((s) => (
                <li key={s.title}>
                  <strong>{s.title}</strong>
                  <p>{s.detail}</p>
                </li>
              ))}
            </ol>
            {reached.length > 0 && (
              <div className="table-card">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>After</th>
                      <th className="num">The call</th>
                      <th className="num">{call.benchmarkTicker}</th>
                      <th className="num">Difference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reached.map((h) => {
                      const r = call.horizons[h.key]!;
                      return (
                        <tr key={h.key}>
                          <td>{h.label}</td>
                          <td className="num">
                            <Pct value={r.returnPct} />
                          </td>
                          <td className="num">
                            <Pct value={r.benchmarkPct} />
                          </td>
                          <td className="num">
                            <Pct value={r.alphaPct} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="muted small">
              {call.basis === 'inferred' && 'The author did not label a side. We read it from the write-up. '}
              Prices include dividends and splits.{' '}
              <Link href="/methodology" className="text-link">
                How scoring works
              </Link>{' '}
              or{' '}
              <Link href="/corrections" className="text-link">
                report a mistake
              </Link>
              .
            </p>
          </section>
        </div>

        <aside className={styles.side}>
          {claims.length > 0 && (
            <section className="card">
              <h2>Follow this case</h2>
              <FollowCase callId={call.id} count={claims.length} settled={claims.filter(isSettled).map((c) => c.id)} />
            </section>
          )}
          <ShareCard
            heading="Share this receipt"
            card={`/calls/${call.id}/card`}
            file={`stockpitches-${call.ticker.toLowerCase()}.png`}
            title={receiptTitle(call)}
            text={`${receiptTitle(call)}: ${verdict(call)}`}
            note="Winning and losing calls get the same card."
          />
          <section className="card">
            <h2>{call.authorFirm}</h2>
            <p>
              <HitRate record={record} />
            </p>
            <p className="muted small">
              {record.scoredCalls
                ? `Beat the index with that share of ${record.scoredCalls} scored ${record.scoredCalls === 1 ? 'call' : 'calls'}.`
                : 'The record starts with the first scored call.'}
            </p>
            <Link href={`/authors/${call.authorSlug}`} className="text-link">
              See every call
            </Link>
          </section>
          {others.length > 0 && (
            <section className="card">
              <h2>Also on {call.ticker}</h2>
              <ul className={styles.others}>
                {others.slice(0, 5).map((c) => (
                  <li key={c.id}>
                    <Link href={`/calls/${c.id}`}>
                      <Side direction={c.direction} /> {c.authorFirm}
                    </Link>
                    <Pct value={c.alphaPct} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
