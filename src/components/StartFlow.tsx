'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, FileUp, Plus, X } from 'lucide-react';
import type { StartAuthor } from '@/app/start/page';
import { useInbox } from '@/context/InboxContext';
import { usePro } from '@/context/ProContext';
import { formatDay } from '@/lib/format';
import { parseBrokerCsv, parseHoldings, type ParsedHolding } from '@/lib/holdings';
import type { CoverageCard } from '@/lib/portfolio';
import { useCards } from '@/lib/use-cards';
import { Pct } from '@/components/ui';
import styles from './StartFlow.module.css';

const STEPS = ['Your stocks', 'Authors', 'What we found'];
const MAX_FILE_BYTES = 2_000_000;
const AUTHORS_SHOWN = 10;

function StocksStep({ coverage, popular }: { coverage: CoverageCard[]; popular: string[] }) {
  const { portfolio, addPositions, addPosition, removePosition, isHeld, limits } = usePro();
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const names = useMemo(() => new Map(coverage.map((c) => [c.ticker, c.name])), [coverage]);

  function add(items: ParsedHolding[]) {
    const { added, skipped } = addPositions(items);
    setNote(
      skipped
        ? `Added ${added}. ${skipped} did not fit, because the free plan holds ${limits.positions} stocks.`
        : added
          ? `Added ${added} ${added === 1 ? 'stock' : 'stocks'}.`
          : 'Those are already on your list.'
    );
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return setNote('That file is too large to be a list of holdings.');
    const items = parseBrokerCsv(await file.text().catch(() => ''));
    if (!items) return setNote('We could not find a column of tickers in that file. A CSV download of your positions works best.');
    if (!items.length) return setNote('That file has a ticker column, but no stocks we could read.');
    add(items);
  }

  return (
    <>
      <form
        className={styles.add}
        onSubmit={(e) => {
          e.preventDefault();
          const items = parseHoldings(text);
          if (!items.length) return setNote('We could not find a ticker in that. Try LKQ, MELI, RBLX.');
          add(items);
          setText('');
        }}
      >
        <label className="field">
          Type or paste your tickers
          <textarea
            className="input-control"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="LKQ, MELI, RBLX"
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
          Add
        </button>
      </form>
      <div className={styles.file}>
        <label className="btn btn-secondary">
          <FileUp size={16} aria-hidden="true" /> Use a file from my broker
          <input
            type="file"
            accept=".csv,.tsv,.txt,text/csv"
            onChange={(e) => {
              void readFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        <span className="muted small">A CSV of your positions. It is read on this device and never uploaded.</span>
      </div>
      <p role="status" className={`small ${styles.note}`}>
        {note}
      </p>

      {portfolio.positions.length > 0 && (
        <section>
          <h2>On your list</h2>
          <ul className={styles.chosen}>
            {portfolio.positions.map((p) => (
              <li key={p.ticker}>
                <strong>{p.ticker}</strong>
                <button type="button" onClick={() => removePosition(p.ticker)} aria-label={`Remove ${p.ticker}`}>
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>People are writing about</h2>
        <ul className={styles.picks}>
          {popular.map((t) => (
            <li key={t}>
              <button
                type="button"
                aria-pressed={isHeld(t)}
                onClick={() => {
                  if (isHeld(t)) removePosition(t);
                  else if (addPosition(t) === 'limit') setNote(`The free plan holds ${limits.positions} stocks.`);
                }}
              >
                <span className="ticker-badge">{t}</span>
                <span className={styles.name}>{names.get(t)}</span>
                {isHeld(t) ? <Check size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function AuthorsStep({ authors }: { authors: StartAuthor[] }) {
  const { portfolio, follows, toggleFollow } = usePro();
  const held = new Set(portfolio.positions.map((p) => p.ticker));
  const list = authors
    .map((a) => ({ ...a, about: a.tickers.filter((t) => held.has(t)) }))
    .sort((a, b) => b.about.length - a.about.length || b.scoredCalls - a.scoredCalls)
    .slice(0, AUTHORS_SHOWN);
  return (
    <ul className={styles.authors}>
      {list.map((a) => (
        <li key={a.slug}>
          <button type="button" aria-pressed={follows(a.slug)} onClick={() => toggleFollow(a.slug)}>
            <span>
              <strong>{a.firm}</strong>
              <span className="muted small">
                {a.about.length ? `Wrote about your ${a.about.slice(0, 3).join(', ')}` : `${a.scoredCalls} scored ${a.scoredCalls === 1 ? 'call' : 'calls'}`}
              </span>
            </span>
            <span className={styles.record}>
              {a.avgAlphaPct === null ? <span className="muted small">Not scored yet</span> : <Pct value={a.avgAlphaPct} />}
              {a.avgAlphaPct !== null && <span className="muted small">average vs index</span>}
            </span>
            {follows(a.slug) ? <Check size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
          </button>
        </li>
      ))}
    </ul>
  );
}

function ResultStep({ coverage }: { coverage: CoverageCard[] }) {
  const { portfolio, authenticated } = usePro();
  const { status, items, unread } = useInbox();
  const { cards, looking, unread: notRead } = useCards(coverage, portfolio.positions.map((p) => p.ticker));
  const mine = portfolio.positions.flatMap((p) => cards.get(p.ticker) ?? []);
  const none = portfolio.positions.filter((p) => !cards.has(p.ticker) && (looking || !notRead.has(p.ticker))).map((p) => p.ticker);
  const failed = looking ? [] : portfolio.positions.filter((p) => !cards.has(p.ticker) && notRead.has(p.ticker)).map((p) => p.ticker);
  const read = mine.filter((c) => c.outside || !c.calls.length);
  const lines = [
    { hit: mine.filter((c) => c.calls.some((k) => k.direction === 'long')), one: 'has been pitched', many: 'have been pitched', tone: '' },
    { hit: mine.filter((c) => c.calls.some((k) => k.direction === 'short')), one: 'has someone betting against it', many: 'have someone betting against them', tone: 'down' },
    { hit: mine.filter((c) => c.calls.some((k) => k.health === 'broken')), one: 'fails its SEC checks', many: 'fail their SEC checks', tone: 'down' },
    { hit: mine.filter((c) => c.insiderBuyers > 0), one: 'had insiders buying in the last 180 days', many: 'had insiders buying in the last 180 days', tone: 'up' },
    { hit: read, one: 'is covered from its SEC filings alone', many: 'are covered from their SEC filings alone', tone: '' },
  ].filter((l) => l.hit.length);
  const next = mine
    .filter((c) => c.nextReport)
    .sort((a, b) => a.nextReport!.localeCompare(b.nextReport!))[0];

  return (
    <>
      <ul className={styles.found}>
        {lines.map((l) => (
          <li key={l.many}>
            <strong className={l.tone}>{l.hit.length}</strong>
            <span>
              {l.hit.length === 1 ? l.one : l.many}
              <span className={styles.badges}>
                {l.hit.slice(0, 6).map((c) => (
                  <Link key={c.ticker} href={`/stocks/${c.slug}`} className="ticker-badge">
                    {c.ticker}
                  </Link>
                ))}
              </span>
            </span>
          </li>
        ))}
        {!lines.length && (
          <li>
            <strong>0</strong>
            <span>{looking ? 'Reading the filings of your stocks. This takes a few seconds.' : failed.length ? 'The SEC did not answer just now. Your stocks are saved, so please look again in a few minutes.' : 'We do not know these as US-listed stocks. They stay on your list, and we tell you when an author we follow writes about them.'}</span>
          </li>
        )}
      </ul>
      {next && (
        <p>
          Next up: {next.name} should report around {formatDay(next.nextReport!)}.
        </p>
      )}
      {failed.length > 0 && lines.length > 0 && <p className="muted small">We could not read the filings of {failed.join(', ')} just now. Please look again in a few minutes.</p>}
      {none.length > 0 && lines.length > 0 && (
        <p className="muted small">
          {looking ? `Still reading the filings of ${none.join(', ')}.` : `We could not find ${none.join(', ')} on a US exchange. ${none.length === 1 ? 'It stays' : 'They stay'} on your list.`}
        </p>
      )}

      {status === 'ready' && items.length > 0 && (
        <section>
          <h2>What changed lately</h2>
          <ul className={styles.latest}>
            {items.slice(0, 3).map((i) => (
              <li key={i.key}>
                <Link href={`/stocks/${i.companySlug}`}>{i.title}</Link>
                {i.date && <time dateTime={i.date}>{formatDay(i.date)}</time>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={styles.finish}>
        <Link href="/portfolio/inbox" className="btn btn-primary">
          {unread ? `Open my inbox (${unread})` : 'Open my inbox'}
        </Link>
        {portfolio.positions.length > 0 && (
          <Link
            href={`/replay?stocks=${encodeURIComponent(portfolio.positions.slice(0, 40).map((p) => p.ticker).join(','))}`}
            className="btn btn-secondary"
          >
            See the past year
          </Link>
        )}
        <Link href="/portfolio/checkup" className="btn btn-secondary">
          Check my mix
        </Link>
        <Link href="/portfolio/alerts" className="btn btn-secondary">
          Set a price alert
        </Link>
      </div>
      {!authenticated && (
        <p className="muted small">
          Your list lives in this browser.{' '}
          <Link href="/login?next=/portfolio" className="text-link">
            Sign in with your email
          </Link>{' '}
          to keep it and use it on your phone. It is free.
        </p>
      )}
    </>
  );
}

const HEADINGS = [
  { title: 'What do you own?', text: 'Add a few stocks and we show you what people are saying about them. No account needed.' },
  { title: 'Whose calls do you want to follow?', text: 'New calls from these authors land in your inbox. Skip this if nobody stands out.' },
  { title: 'Here is what we found', text: 'About the stocks on your list, right now.' },
];

export function StartFlow({ coverage, popular, authors }: { coverage: CoverageCard[]; popular: string[]; authors: StartAuthor[] }) {
  const { ready, portfolio } = usePro();
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  // The page changes under the reader, so a new step starts at its heading.
  useEffect(() => {
    if (!moved.current) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  const go = (to: number) => {
    moved.current = true;
    setStep(to);
  };
  const last = step === STEPS.length - 1;

  return (
    <div className={styles.flow}>
      <ol className={styles.progress} aria-label="Progress">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? 'step' : undefined} className={i <= step ? styles.done : ''}>
            {name}
          </li>
        ))}
      </ol>
      <h1 ref={heading} tabIndex={-1} className="display">
        {HEADINGS[step].title}
      </h1>
      <p className={styles.lead}>{HEADINGS[step].text}</p>

      {!ready ? (
        <p className="muted">One moment</p>
      ) : step === 0 ? (
        <StocksStep coverage={coverage} popular={popular} />
      ) : step === 1 ? (
        <AuthorsStep authors={authors} />
      ) : (
        <ResultStep coverage={coverage} />
      )}

      <div className={last ? styles.navLast : styles.nav}>
        {step > 0 && (
          <button type="button" className="btn btn-ghost" onClick={() => go(step - 1)}>
            Go back
          </button>
        )}
        {!last && (
          <button type="button" className="btn btn-emerald" disabled={!portfolio.positions.length} onClick={() => go(step + 1)}>
            {step === 0 ? 'Continue' : portfolio.follows.length ? 'Show me what you found' : 'Skip and show me'}
          </button>
        )}
      </div>
    </div>
  );
}
