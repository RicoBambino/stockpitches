import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { ENOUGH_CALLS, type NewsletterCall, type SkipReason } from '@/engine/newsletter';
import { checkNewsletter, checksAreOpen, hostOf, type CheckAnswer, type NewsletterCheck } from '@/lib/check-newsletter';
import { formatDay, SITE_URL } from '@/lib/format';
import { pageOf } from '@/lib/outside';
import { Pct, Side } from '@/components/ui';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Check any stock newsletter',
  description: 'Paste a link to a stock newsletter and see how the picks it made in public did against the index, every one of them.',
  alternates: { canonical: `${SITE_URL}/check` },
};

const EXAMPLES = ['thebearcave.substack.com', 'www.valuedontlie.com', 'clarkstreetvalue.blogspot.com'];
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

const LEFT_OUT: Record<SkipReason, string> = {
  no_stock: 'name no US stock we can be sure of',
  unclear: 'take no clear side',
  other: 'are interviews, link lists or news',
  closed: 'are about a position the author has closed',
  repeat: 'come back to a stock that is counted already',
};

function CallsTable({ calls }: { calls: NewsletterCall[] }) {
  return (
    <div className="table-card">
      <table className="data-table">
        <thead>
          <tr>
            <th>Stock</th>
            <th>The post</th>
            <th>Published</th>
            <th className="num">Result</th>
            <th className="num">Index</th>
            <th className="num">Difference</th>
          </tr>
        </thead>
        <tbody>
          {calls.map((c) => {
            const page = pageOf(c.ticker);
            return (
              <tr key={`${c.ticker}:${c.side}`}>
                <td>
                  <Link href={`/stocks/${page?.slug ?? c.ticker.toLowerCase()}`} prefetch={false} className={styles.name}>
                    <span className="ticker-badge">{c.ticker}</span>
                  </Link>{' '}
                  <Side direction={c.side} />
                  {c.result && (
                    <div className={styles.onPhone} aria-hidden="true">
                      <strong>
                        <Pct value={c.result.alphaPct} />
                      </strong>
                    </div>
                  )}
                </td>
                <td className={styles.post}>
                  <a href={c.url} target="_blank" rel="noopener nofollow ugc" className="text-link">
                    {c.title}
                  </a>
                  <div className="muted small">
                    {c.basis === 'stated' ? 'The text takes this side' : 'A write-up of one stock, read as a case for it'}
                    {c.paid && ', for paying readers'}
                  </div>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDay(c.at)}</td>
                {c.result ? (
                  <>
                    <td className="num">
                      <Pct value={c.result.returnPct} />
                    </td>
                    <td className="num">
                      <Pct value={c.result.benchmarkPct} />
                    </td>
                    <td className="num">
                      <strong>
                        <Pct value={c.result.alphaPct} />
                      </strong>
                    </td>
                  </>
                ) : (
                  <td className="num muted" colSpan={3}>
                    Too new, or no price
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Report({ check: c }: { check: NewsletterCheck }) {
  const { scored, ahead, medianPct } = c.record;
  const left = Object.entries(c.skipped) as [SkipReason, number][];
  return (
    <>
      <section className="card">
        <h2>{c.name}</h2>
        <p className="muted small" style={{ margin: '4px 0 0' }}>
          {c.host}. We read {count(c.posts, 'post')}
          {c.from && c.to && ` from ${formatDay(c.from)} to ${formatDay(c.to)}`}.
        </p>
        {scored > 0 ? (
          <>
            <dl className={`figures ${styles.figures}`}>
              <div>
                <dt>Ahead of the index</dt>
                <dd>
                  {ahead} of {scored}
                  <small>{Math.round((ahead / scored) * 100)}% of the calls we can score</small>
                </dd>
              </div>
              <div>
                <dt>The middle call</dt>
                <dd>
                  <Pct value={medianPct} />
                  <small>against the index</small>
                </dd>
              </div>
            </dl>
            <p className={styles.verdict}>
              {scored < ENOUGH_CALLS
                ? `Too few to judge. With ${count(scored, 'call')}, luck explains more than skill does. We would want at least ${ENOUGH_CALLS}.`
                : 'Enough calls to say something, though a rising or falling market in small stocks can still explain a lot of it.'}
            </p>
          </>
        ) : (
          <p className={styles.verdict}>
            {c.calls.length
              ? 'It has calls, but none is old enough to score yet.'
              : 'No post here names a US stock and clearly takes a side, so there is nothing we can score.'}
          </p>
        )}
        {c.followed && (
          <p style={{ margin: 0 }}>
            We follow this author already.{' '}
            <Link href={`/authors/${c.followed.slug}`} className="text-link">
              See the full record of {c.followed.firm}
            </Link>
          </p>
        )}
      </section>

      {c.calls.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Every call we found</h2>
            <p>Newest first. Each is measured from the first market open after the post, with dividends, up to the latest close.</p>
          </div>
          <CallsTable calls={c.calls} />
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2>What we left out</h2>
        </div>
        <ul className={styles.left}>
          {left.map(([why, n]) => (
            <li key={why}>
              <strong>{n}</strong> {n === 1 ? LEFT_OUT[why].replace(/^name /, 'names ').replace(/^take /, 'takes ').replace(/^are interviews, link lists/, 'is an interview, a link list').replace(/^are /, 'is ').replace(/^come /, 'comes ') : LEFT_OUT[why]}
            </li>
          ))}
          {c.paidPosts > 0 && (
            <li>
              {c.paidPosts === c.posts ? 'All of its posts are' : `${count(c.paidPosts, 'post')} ${c.paidPosts === 1 ? 'is' : 'are'}`} for paying readers. We only saw the title and summary, so picks made
              further down are missing.
            </li>
          )}
        </ul>
        <p className="muted small">
          A program read these posts, and it can get a side wrong. Open the post before you rely on a line, and{' '}
          <Link href="/corrections" className="text-link">
            see how we handle mistakes
          </Link>
          . A past record says little about the next call.
        </p>
      </section>
    </>
  );
}

const REFUSED = {
  no_feed: 'We found no open list of posts there. The site may be fully private, or it is not a newsletter.',
  not_allowed: 'That site asks programs like ours not to read its posts, so we do not.',
};

async function Result({ searchParams }: { searchParams: Promise<{ site?: string | string[] }> }) {
  const { site } = await searchParams;
  const typed = Array.isArray(site) ? site[0] : site;
  if (!checksAreOpen())
    return <p className="empty">This check is not open yet. It needs a price source we are still setting up, and we would rather show nothing than half a record.</p>;
  if (!typed) return null;
  const host = hostOf(typed);
  if (!host) return <p className="empty">That does not look like the address of a website. Try something like {EXAMPLES[0]}.</p>;
  const answer: CheckAnswer | null = await checkNewsletter(host).catch(() => null);
  if (!answer) return <p className="empty">{host} did not answer in time, or too many checks are running. Please try again in a minute.</p>;
  if (!answer.ok) return <p className="empty">{REFUSED[answer.reason]}</p>;
  return <Report check={answer.check} />;
}

/** The address stays in the field, so a small change does not mean typing it again. */
async function Field({ searchParams }: { searchParams: Promise<{ site?: string | string[] }> }) {
  const { site } = await searchParams;
  return <SiteInput value={Array.isArray(site) ? site[0] : site} />;
}

const SiteInput = ({ value }: { value?: string }) => (
  <input
    key={value}
    id="site"
    name="site"
    className="input-control"
    defaultValue={value}
    placeholder="name.substack.com"
    autoComplete="off"
    autoCapitalize="none"
    spellCheck={false}
    inputMode="url"
    maxLength={300}
    required
  />
);

export default function CheckPage({ searchParams }: { searchParams: Promise<{ site?: string | string[] }> }) {
  return (
    <div className="container page-shell" style={{ maxWidth: 1000 }}>
      <header className="page-head">
        <h1>Is that newsletter any good?</h1>
        <p>
          Before you pay for one, paste its address. We read its public posts, find every one that takes a side on a US stock, and show how each
          did against the index.
        </p>
      </header>
      <form action="/check" className={styles.form}>
        <label className="field" htmlFor="site">
          Address of the newsletter
        </label>
        <Suspense fallback={<SiteInput />}>
          <Field searchParams={searchParams} />
        </Suspense>
        <button type="submit" className="btn btn-primary">
          <Search size={16} aria-hidden="true" />
          Check it
        </button>
      </form>
      <p className="muted small">
        Works with Substack and most sites that have a feed. Try{' '}
        {EXAMPLES.map((e, i) => (
          <span key={e}>
            {i > 0 && (i === EXAMPLES.length - 1 ? ' or ' : ', ')}
            <a href={`/check?site=${e}`} className="text-link" rel="nofollow">
              {e.replace(/^www\./, '')}
            </a>
          </span>
        ))}
        .
      </p>
      <div className={styles.result}>
        <Suspense fallback={<p className="card muted">Reading the posts and looking up prices. This can take up to half a minute.</p>}>
          <Result searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
