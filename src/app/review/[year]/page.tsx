import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ResultBars } from '@/components/ResultBars';
import { ShareCard } from '@/components/ShareCard';
import { Pct, Side } from '@/components/ui';
import type { YearCall, YearReview } from '@/engine/year-review';
import { yearHeadline } from '@/engine/year-review';
import { formatDay, SITE_URL } from '@/lib/format';
import { getReviewYears, getYearReview } from '@/lib/repository';
import styles from './page.module.css';

// Every known year is built ahead of time, so there is no loading state to stream.
export const instant = false;

type Params = Promise<{ year: string }>;

export function generateStaticParams() {
  return getReviewYears().map((year) => ({ year: String(year) }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { year } = await params;
  const review = getYearReview(year);
  if (!review) return { title: 'Year not found' };
  const title = `${year} in stock pitches`;
  const description = `${review.calls} stock calls from ${review.authors} independent authors, ${howMany(review)}. ${yearHeadline(review)}. The best, the worst and what separated them.`;
  const image = { url: `${SITE_URL}/review/${year}/card`, width: 1200, height: 630, alt: `${title}: ${yearHeadline(review)}` };
  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/review/${year}` },
    openGraph: { title, description, images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

const howMany = (r: YearReview) => (r.scored === r.calls ? 'all scored' : `${r.scored} of them scored`);

function Calls({ title, note, list }: { title: string; note: string; list: YearCall[] }) {
  if (!list.length) return null;
  return (
    <section className="card">
      <h2>{title}</h2>
      <p className="muted small">{note}</p>
      <ol className={styles.calls}>
        {list.map(({ call, alphaPct }) => (
          <li key={call.id}>
            <div>
              <Link href={`/calls/${call.id}`}>
                <span className="ticker-badge">{call.ticker}</span> {call.companyName}
              </Link>
              <small>
                <Side direction={call.direction} /> {call.authorFirm}, {formatDay(call.publishedAt)}
              </small>
            </div>
            <strong>
              <Pct value={alphaPct} />
            </strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default async function YearPage({ params }: { params: Params }) {
  const { year } = await params;
  const review = getYearReview(year);
  if (!review) notFound();
  const others = getReviewYears().filter((y) => y !== review.year);

  return (
    <div className="container page-shell">
      <header className={styles.top}>
        <h1>{review.year} in stock pitches</h1>
        <p className={styles.headline}>{yearHeadline(review)}.</p>
        <dl className="figures">
          <div>
            <dt>Calls</dt>
            <dd>
              {review.calls}
              <small>on {review.stocks} stocks</small>
            </dd>
          </div>
          <div>
            <dt>Authors</dt>
            <dd>
              {review.authors}
              <small>none of them paid to be here</small>
            </dd>
          </div>
          <div>
            <dt>Beat the index</dt>
            <dd>
              {review.aheadPct}%<small>of {review.scored} scored calls</small>
            </dd>
          </div>
          <div>
            <dt>Middle call</dt>
            <dd>
              <Pct value={review.middlePct} />
              <small>versus the index</small>
            </dd>
          </div>
        </dl>
        <p className="muted small">
          Every call published in {review.year}, measured from the next market open to {formatDay(review.until)}.
          {!review.finished && ' The year is not over yet, so these numbers still move.'}
        </p>
      </header>

      <div className={styles.pair}>
        <Calls title="The best calls" note="Points ahead of the index." list={review.best} />
        <Calls title="The worst calls" note="Points behind the index. They stay on the page." list={review.worst} />
      </div>

      <section className="section">
        <div className="section-head">
          <h2>Who had a good year</h2>
          <p>Average result against the index, for authors with three or more scored calls in {review.year}.</p>
        </div>
        <div className="card">
          <ResultBars groups={review.authorResults} href={(slug) => `/authors/${slug}`} />
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>What separated them</h2>
          <p>The same calls, split four ways. Each bar is the average result against the index.</p>
        </div>
        <div className={styles.splits}>
          <div className="card">
            <h3>Did the company’s own numbers agree?</h3>
            <ResultBars groups={review.checks} />
            <p className="muted small">
              Checks compare each case with the company’s SEC filings as they stand today, so this looks back. It does not
              predict.
            </p>
          </div>
          <div className="card">
            <h3>Long or short</h3>
            <ResultBars groups={review.sides} />
            <p className="muted small">A short counts as ahead when the stock falls behind the index.</p>
          </div>
          <div className="card">
            <h3>By sector</h3>
            <ResultBars groups={review.sectors} href={(slug) => `/sectors/${slug}`} />
          </div>
          <div className="card">
            <h3>By month of the call</h3>
            <ResultBars groups={review.months} />
          </div>
        </div>
      </section>

      <section className={`section ${styles.end}`}>
        <ShareCard
          heading={`Share ${review.year}`}
          card={`/review/${review.year}/card`}
          file={`stockpitches-${review.year}.png`}
          title={`${review.year} in stock pitches`}
          text={`${review.calls} stock calls, ${howMany(review)}. ${yearHeadline(review)}.`}
          note="The picture updates with the page."
        />
        <div className="card">
          <h2>How was your {review.year}?</h2>
          <p>Write down the calls you made this year and we score them the same way, against the same index.</p>
          <Link href="/portfolio/calls" className="btn btn-primary">
            Score my calls
          </Link>
          {others.length > 0 && (
            <p className="small">
              Other years:{' '}
              {others.map((y, i) => (
                <span key={y}>
                  {i > 0 && ', '}
                  <Link href={`/review/${y}`} className="text-link">
                    {y}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
