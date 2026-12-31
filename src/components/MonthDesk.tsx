'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { MonthAnswer } from '@/app/api/month/route';
import { question } from '@/context/InboxContext';
import { usePro } from '@/context/ProContext';
import { alertPath } from '@/lib/inbox';
import { ENOUGH, monthName, monthWords } from '@/lib/month';
import { AftermathList } from '@/components/AftermathList';
import { UpgradeNote } from '@/components/ui';
import styles from './MonthDesk.module.css';

const PAGE = 20;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

function Count({ label, count, right, of, went }: { label: string; count: number; right: number; of: number; went: 'worse' | 'better' }) {
  if (!count) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {count}
        {of >= ENOUGH && (
          <small>
            {right} of {of === count ? 'them' : `the ${of} with a price`} then did {went} than the S&P 500
          </small>
        )}
      </dd>
    </div>
  );
}

/** A month of changes on the reader's own list, with what came after each. */
export function MonthDesk() {
  const router = useRouter();
  const month = useSearchParams().get('month') ?? '';
  const { portfolio, ready, isPro } = usePro();
  const asked = useMemo(() => (ready ? question(portfolio) : null), [portfolio, ready]);
  const [loaded, setLoaded] = useState<{ to: string; answer: MonthAnswer | null } | null>(null);
  const [shown, setShown] = useState(PAGE);
  const key = `${month}:${asked}`;

  useEffect(() => {
    if (!asked) return;
    const controller = new AbortController();
    fetch(`/api/month?month=${encodeURIComponent(month)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: asked,
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<MonthAnswer>) : null))
      .then((answer) => setLoaded({ to: `${month}:${asked}`, answer }))
      .catch(() => !controller.signal.aborted && setLoaded({ to: `${month}:${asked}`, answer: null }));
    return () => controller.abort();
  }, [asked, month]);

  if (ready && !asked) {
    return (
      <div className="empty">
        <p style={{ marginTop: 0 }}>Add the stocks you own and this page sums up what happened to them, month by month.</p>
        <Link href="/start" className="btn btn-primary">
          Add your stocks
        </Link>
      </div>
    );
  }
  if (!loaded) return <p className="card muted">Going through your month</p>;
  const { answer } = loaded;
  if (!answer) return <p className="empty">We could not load your month. Reload the page to try again.</p>;

  const busy = new Set(answer.items.map((i) => i.ticker)).size;
  const warnings = answer.items.filter((i) => i.tone === 'negative').length;
  const good = answer.items.filter((i) => i.tone === 'positive').length;
  return (
    <div className={styles.desk} aria-busy={loaded.to !== key}>
      <div className="segmented" role="group" aria-label="Month">
        {[...answer.months].reverse().map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={m === answer.month}
            onClick={() => {
              setShown(PAGE);
              router.replace(`/portfolio/month?month=${m}`, { scroll: false });
            }}
          >
            {monthName(m, 'short')}
          </button>
        ))}
      </div>

      <section className="card">
        <h2>
          {monthName(answer.month)}: {answer.hidden > 0 && !answer.items.length ? `${plural(answer.hidden, 'change')} in the last week` : monthWords(answer)}
        </h2>
        {answer.items.length > 0 && (
          <dl className={`figures ${styles.figures}`}>
            <div>
              <dt>Stocks with news</dt>
              <dd>
                {busy}
                {answer.quiet.length > 0 && <small>{answer.quiet.length} stayed quiet</small>}
              </dd>
            </div>
            <Count label="Warnings" count={warnings} right={answer.bad.worse} of={answer.bad.worse + answer.bad.better} went="worse" />
            <Count label="Good news" count={good} right={answer.good.better} of={answer.good.worse + answer.good.better} went="better" />
          </dl>
        )}
        {answer.quiet.length > 0 && (
          <p className="muted small">
            Nothing to report on {answer.quiet.slice(0, 15).join(', ')}
            {answer.quiet.length > 15 && ` and ${answer.quiet.length - 15} more`}.
          </p>
        )}
        {answer.unread.length > 0 && (
          <p className="muted small">
            We have no filings for {answer.unread.slice(0, 15).join(', ')}
            {answer.unread.length > 15 && ` and ${answer.unread.length - 15} more`}, so we cannot say anything about {answer.unread.length === 1 ? 'it' : 'them'}.
          </p>
        )}
      </section>

      {answer.hidden > 0 && (
        <UpgradeNote>
          {plural(answer.hidden, 'more change')} from the last week. Pro shows {answer.hidden === 1 ? 'it the day it happens' : 'them the day they happen'} and emails you.
        </UpgradeNote>
      )}

      {answer.open.length > 0 && (
        <section>
          <h2>Still open</h2>
          <ul className={styles.open}>
            {answer.open.map((a) => (
              <li key={a.key}>
                <Link href={alertPath(a)}>{a.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {answer.highlights.length > 0 && (
        <section>
          <h2>What moved most afterwards</h2>
          <p className="muted small">Against the S&P 500, up to the latest close. We show it whether the change pointed the right way or not.</p>
          <AftermathList items={answer.highlights} />
        </section>
      )}

      {answer.items.length > 0 && (
        <section>
          <h2>Everything that changed</h2>
          <AftermathList items={answer.items.slice(0, shown)} />
          {answer.items.length > shown && (
            <button type="button" className="btn btn-secondary" style={{ marginTop: 16 }} onClick={() => setShown(shown + PAGE)}>
              Show more
            </button>
          )}
        </section>
      )}

      <p className="muted small">
        {isPro
          ? 'With alerts switched on, this page comes by email in the first days of each month.'
          : 'With Pro this page comes by email in the first days of each month.'}{' '}
        A handful of alerts proves little either way, and past moves say nothing about the next ones.
      </p>
    </div>
  );
}
