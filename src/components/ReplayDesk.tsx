'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowDownRight } from 'lucide-react';
import type { ReplayAnswer } from '@/app/api/replay/route';
import { usePro } from '@/context/ProContext';
import { formatDay } from '@/lib/format';
import { parseHoldings } from '@/lib/holdings';
import { alertPath } from '@/lib/inbox';
import { EVENT_ICONS } from '@/components/EventFeed';
import { Pct, UpgradeNote } from '@/components/ui';
import feed from './EventFeed.module.css';
import styles from './ReplayDesk.module.css';

const EXAMPLES = ['AAPL, TSLA, NVDA', 'TPB, SNDA, FLO', 'BA, INTC, WBD'];
const PAGE = 25;
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

type Loaded = { asked: string; answer: ReplayAnswer | null; error: string | null };

/** "3 of 5 did worse than the index afterwards", whichever way it went. */
function Tally({ label, worse, better, warned }: { label: string; worse: number; better: number; warned: boolean }) {
  const total = worse + better;
  if (!total) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {warned ? worse : better} of {total}
      </dd>
      <dd className="muted small">then did {warned ? 'worse' : 'better'} than the S&P 500</dd>
    </div>
  );
}

export function ReplayDesk() {
  const router = useRouter();
  const asked = parseHoldings((useSearchParams().get('stocks') ?? '').replaceAll(',', ' '))
    .map((h) => h.ticker)
    .join(',');
  const { portfolio, isHeld, addPositions } = usePro();
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!asked) return;
    const controller = new AbortController();
    fetch(`/api/replay?stocks=${encodeURIComponent(asked)}`, { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json();
        setLoaded({ asked, answer: res.ok ? body : null, error: res.ok ? null : body.error });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ asked, answer: null, error: 'We could not load that. Please try again in a minute.' });
      });
    return () => controller.abort();
  }, [asked, attempt]);

  function again() {
    setLoaded(null);
    setAttempt((n) => n + 1);
  }

  function show(tickers: string[]) {
    setNote(null);
    setShown(PAGE);
    // The same list again leaves the address as it is, so ask once more ourselves.
    if (tickers.join(',') === asked) return again();
    router.replace(`/replay?stocks=${encodeURIComponent(tickers.join(','))}`, { scroll: false });
  }

  function submit(value: string) {
    const tickers = parseHoldings(value).map((h) => h.ticker);
    if (!tickers.length) return setNote('We could not find a ticker in that. Try AAPL, TSLA, NVDA.');
    show(tickers);
  }

  const mine = portfolio.positions.map((p) => p.ticker);
  const current = loaded?.asked === asked ? loaded : null;
  const answer = asked ? current?.answer : null;
  const items = answer ? [...answer.items].sort((a, b) => b.date!.localeCompare(a.date!)) : [];
  const unpriced = answer?.stocks.filter((s) => !s.priced) ?? [];
  const toAdd = answer?.stocks.filter((s) => !isHeld(s.ticker)) ?? [];

  return (
    <div className={styles.desk}>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        <label className="field">
          Your tickers
          <input
            className="input-control"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="AAPL, TSLA, NVDA"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
          Show the past year
        </button>
      </form>
      <div className={styles.quick}>
        {mine.length > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => show(mine.slice(0, 40))}>
            Use my list
          </button>
        )}
        {EXAMPLES.map((x) => (
          <button key={x} type="button" className="btn btn-secondary btn-sm" onClick={() => submit(x)}>
            {x}
          </button>
        ))}
      </div>
      <p role="status" className={note || (asked && !current) ? 'muted' : 'visually-hidden'}>
        {note ?? (asked && !current ? 'Reading a year of filings and calls. This can take a few seconds.' : answer ? count(items.length, 'alert') : '')}
      </p>
      {asked && current?.error && <p className="empty">{current.error}</p>}

      {answer && (
        <>
          <section className={`card ${styles.summary}`}>
            <h2>
              {items.length
                ? `${count(items.length, 'alert')} on ${count(answer.stocks.length, 'stock')} in the past year`
                : 'Nothing we would have written to you about'}
            </h2>
            <dl>
              <Tally label="Alerts that something was wrong" {...answer.bad} warned />
              <Tally label="Alerts with good news" {...answer.good} warned={false} />
            </dl>
            <p className="muted small">
              Measured from the first close after the alert to the latest one. A handful of alerts proves little either way. We made this
              list with today’s rules from the dates on the filings and posts. The site itself is newer than most of them.
            </p>
            {answer.missing.length > 0 && (
              <p className="muted small">We do not know {answer.missing.join(', ')}. Only stocks listed in the US work here.</p>
            )}
            {answer.unread.length > 0 && (
              <p className="muted small">
                The SEC did not answer in time for {answer.unread.join(', ')}.{' '}
                <button type="button" className="text-link" onClick={again}>
                  Try again
                </button>
              </p>
            )}
            {toAdd.length > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const { added, skipped } = addPositions(toAdd.map((s) => ({ ticker: s.ticker })));
                  setNote(`Added ${count(added, 'stock')}.${skipped ? ` ${skipped} did not fit on the free plan.` : ''}`);
                }}
              >
                Watch {toAdd.length === 1 ? 'this stock' : `these ${toAdd.length} stocks`} from now on
              </button>
            )}
            {toAdd.length === 0 && answer.stocks.length > 0 && (
              <Link href="/portfolio/inbox" className="btn btn-primary">
                Open my inbox
              </Link>
            )}
          </section>

          {answer.hidden > 0 && (
            <UpgradeNote>
              {count(answer.hidden, 'more alert')} from the last week. Pro shows them the day they happen and emails you.
            </UpgradeNote>
          )}

          {items.length > 0 && (
            <ul className={feed.feed}>
              {items.slice(0, shown).map((i) => {
                const Icon = i.type === 'big_move' && i.tone === 'negative' ? ArrowDownRight : EVENT_ICONS[i.type!];
                return (
                  <li key={i.key}>
                    <span className={`${feed.icon} ${feed[i.tone]}`}>
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <div className={feed.body}>
                      <Link href={alertPath(i)} className={feed.title}>
                        {i.title}
                      </Link>
                      {i.detail && <p>{i.detail}</p>}
                      {i.sincePct !== null && (
                        <p className={styles.since}>
                          Since then: {i.ticker} <Pct value={i.sincePct} />
                          {i.indexPct !== null && (
                            <>
                              , S&P 500 <Pct value={i.indexPct} />
                            </>
                          )}
                        </p>
                      )}
                    </div>
                    <time dateTime={i.date!}>{formatDay(i.date!)}</time>
                  </li>
                );
              })}
            </ul>
          )}
          {items.length > shown && (
            <button type="button" className="btn btn-secondary" onClick={() => setShown(shown + PAGE)}>
              Show more
            </button>
          )}
          {unpriced.length > 0 && items.length > 0 && (
            <p className="muted small">
              We have no prices for {unpriced.map((s) => s.ticker).join(', ')}, because we only follow the price of a stock with a
              current call. Those alerts come from SEC filings alone.
            </p>
          )}
        </>
      )}
    </div>
  );
}
