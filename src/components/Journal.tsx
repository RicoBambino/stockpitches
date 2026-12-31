'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import { useInbox } from '@/context/InboxContext';
import { usePro } from '@/context/ProContext';
import { formatDay } from '@/lib/format';
import { formatPrice, isDue } from '@/lib/inbox';
import { PRO_LIMITS } from '@/lib/plans';
import { MAX_NOTE, type JournalStock, type Note } from '@/lib/portfolio';
import { findStock, StockPicker } from '@/components/StockPicker';
import { Pct } from '@/components/ui';
import styles from './Journal.module.css';

/** The reader's own calendar day, not the one in London. */
const localDay = (d: Date) => d.toLocaleDateString('en-CA');
const today = () => localDay(new Date());

/** Reminders follow the day in London, which can be a day ahead. Whichever comes first makes a note due. */
function dueDay(): string {
  const utc = new Date().toISOString().slice(0, 10);
  return utc > today() ? utc : today();
}

function inMonths(n: number): string {
  const now = new Date();
  // Counted from the first, so that the 31st does not spill into the month after.
  const last = new Date(now.getFullYear(), now.getMonth() + n + 1, 0).getDate();
  return localDay(new Date(now.getFullYear(), now.getMonth() + n, Math.min(now.getDate(), last)));
}

/** A report needs a day or two to reach the filings we read. */
function afterReport(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + 2);
  return localDay(d);
}

type When = 'never' | 'month' | 'quarter' | 'report' | 'day';

function NoteForm({ stock }: { stock: JournalStock }) {
  const { addNote, isPro, limits } = usePro();
  const name = useId();
  const [text, setText] = useState('');
  const [when, setWhen] = useState<When>('quarter');
  const [day, setDay] = useState('');
  const [message, setMessage] = useState<React.ReactNode>(null);
  const report = stock.nextReport ? afterReport(stock.nextReport) : null;
  const chosen: Record<When, string | null> = { never: null, month: inMonths(1), quarter: inMonths(3), report, day: day || null };
  const choices: [When, string][] = [
    ['month', 'In a month'],
    ['quarter', 'In 3 months'],
    ...(report ? [['report', 'After the next report'] as [When, string]] : []),
    ['day', 'On a day'],
    ['never', 'No reminder'],
  ];
  const reviewOn = chosen[when];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const words = text.trim();
    if (!words || (when === 'day' && !day)) return;
    const result = addNote({
      ticker: stock.ticker,
      text: words,
      price: stock.price > 0 ? stock.price : null,
      reviewOn,
      outcome: null,
    });
    if (result === 'limit') {
      setMessage(
        <>
          Free accounts keep {limits.notes} notes.{' '}
          <Link href="/pricing" className="text-link">
            Pro keeps {PRO_LIMITS.notes}
          </Link>
        </>
      );
      return;
    }
    if (result === 'exists') {
      setMessage('You already wrote that.');
      return;
    }
    setText('');
    setMessage(
      reviewOn ? `Saved. It comes back in your inbox${isPro ? ' and by email' : ''} on ${formatDay(reviewOn)}.` : 'Saved.'
    );
  }

  return (
    <form onSubmit={submit} className={styles.form}>
      <label className="field">
        What do you think about {stock.name}?
        <textarea
          className="input-control"
          rows={3}
          maxLength={MAX_NOTE}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setMessage(null);
          }}
          placeholder="Why you own it, or what would prove you wrong"
        />
      </label>
      <fieldset className={styles.when}>
        <legend>Look at it again</legend>
        <div>
          {choices.map(([value, label]) => (
            <label key={value}>
              <input type="radio" name={name} checked={when === value} onChange={() => setWhen(value)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        {when === 'day' && (
          <input
            className="input-control"
            type="date"
            aria-label="Day to look at it again"
            required
            min={today()}
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        )}
      </fieldset>
      <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
        Save note
      </button>
      <p className="muted small" role="status">
        {message ??
          (stock.price > 0
            ? `Saved with the last close, ${formatPrice(stock.price)}.${when !== 'day' && reviewOn ? ` Comes back on ${formatDay(reviewOn)}.` : ''}`
            : '')}
      </p>
    </form>
  );
}

const OUTCOMES = { right: 'It held up', wrong: 'It did not hold up' } as const;

function NoteItem({ note, stock }: { note: Note; stock?: JournalStock }) {
  const { updateNote, removeNote } = usePro();
  const { sinceNote } = useInbox();
  const [reviewing, setReviewing] = useState(false);
  const due = isDue(note, dueDay());
  const since = sinceNote[note.id];
  const settle = (patch: Partial<Note>) => {
    updateNote(note.id, patch);
    setReviewing(false);
  };
  return (
    <li className={due ? styles.due : ''}>
      <header>
        {stock && (
          <Link href={`/stocks/${stock.slug}`} className={styles.name}>
            <span className="ticker-badge">{stock.ticker}</span> {stock.name}
          </Link>
        )}
        <time dateTime={note.createdAt}>{formatDay(localDay(new Date(note.createdAt)))}</time>
        <button
          type="button"
          className={styles.icon}
          aria-label={`Remove your note on ${note.ticker}`}
          onClick={() => removeNote(note.id)}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </header>
      <p className={styles.text}>{note.text}</p>
      <p className={styles.meta}>
        {note.price !== null && (
          <span>
            {formatPrice(note.price)} that day
            {since !== undefined && (
              <>
                , <Pct value={since} /> since
              </>
            )}
          </span>
        )}
        {note.outcome && <strong className={note.outcome === 'right' ? 'up' : 'down'}>{OUTCOMES[note.outcome]}</strong>}
        {!due && note.reviewOn && <span>Comes back on {formatDay(note.reviewOn)}</span>}
        {!due && !note.outcome && !reviewing && (
          <button type="button" className={styles.quiet} onClick={() => setReviewing(true)}>
            Review now
          </button>
        )}
      </p>
      {(due || reviewing) && (
        <div className={styles.review} role="group" aria-label={`Did your note on ${note.ticker} hold up?`}>
          <span>Did it hold up?</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => settle({ outcome: 'right', reviewOn: null })}>
            Yes
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => settle({ outcome: 'wrong', reviewOn: null })}>
            No
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => settle({ reviewOn: inMonths(3) })}>
            Too early, ask in 3 months
          </button>
        </div>
      )}
    </li>
  );
}

const newestFirst = (a: Note, b: Note) => b.createdAt.localeCompare(a.createdAt);

/** The card on a stock page. */
export function JournalCard({ stock }: { stock: JournalStock }) {
  const { portfolio } = usePro();
  const mine = portfolio.notes.filter((n) => n.ticker === stock.ticker).sort(newestFirst);
  return (
    <section className="card">
      <h2>Your notes</h2>
      {mine.length > 0 && (
        <ul className={`${styles.notes} ${styles.small}`}>
          {mine.map((n) => (
            <NoteItem key={n.id} note={n} />
          ))}
        </ul>
      )}
      <NoteForm stock={stock} />
    </section>
  );
}

export function Journal({ stocks }: { stocks: JournalStock[] }) {
  const { portfolio, ready } = usePro();
  const [typed, setTyped] = useState('');
  const [only, setOnly] = useState('all');
  if (!ready) return <div className="card muted">Opening your journal</div>;

  const byTicker = new Map(stocks.map((s) => [s.ticker, s]));
  const stock = findStock(stocks, typed);
  const notes = [...portfolio.notes].sort(newestFirst);
  const tickers = [...new Set(notes.map((n) => n.ticker))].sort();
  const filter = tickers.includes(only) ? only : 'all';
  const shown = notes.filter((n) => filter === 'all' || n.ticker === filter);
  const due = shown.filter((n) => isDue(n, dueDay()));
  const rest = shown.filter((n) => !isDue(n, dueDay()));
  const settled = notes.filter((n) => n.outcome);
  const held = portfolio.positions.filter((p) => byTicker.has(p.ticker) && p.ticker !== stock?.ticker).slice(0, 8);
  const list = (items: Note[]) => (
    <ul className={styles.notes}>
      {items.map((n) => (
        <NoteItem key={n.id} note={n} stock={byTicker.get(n.ticker)} />
      ))}
    </ul>
  );

  return (
    <div className={styles.desk}>
      <section className={`card ${styles.write}`} aria-label="Write a note">
        <StockPicker label="Stock" stocks={stocks} value={typed} onChange={setTyped} />
        {held.length > 0 && !stock && (
          <p className={styles.held}>
            <span className="muted small">You own</span>
            {held.map((p) => (
              <button key={p.ticker} type="button" className="ticker-badge" onClick={() => setTyped(p.ticker)}>
                {p.ticker}
              </button>
            ))}
          </p>
        )}
        {stock ? (
          <NoteForm key={stock.ticker} stock={stock} />
        ) : (
          <p className="muted small" role="status">
            {typed.length > 1
              ? 'Pick a stock from the list.'
              : 'We save the last close with every note, so you can see what happened after.'}
          </p>
        )}
      </section>

      {notes.length === 0 ? (
        <div className="empty">No notes yet. Start with a stock you own, and write one line on why you still do.</div>
      ) : (
        <>
          {due.length > 0 && (
            <section>
              <div className="section-head">
                <h2>Time to look again</h2>
              </div>
              {list(due)}
            </section>
          )}
          <section>
            <div className="section-head">
              <div>
                <h2>What you thought</h2>
                <p>
                  {settled.length > 0 && `${settled.filter((n) => n.outcome === 'right').length} of ${settled.length} held up. `}
                  You cannot edit a note after you save it, so hindsight stays out.
                </p>
              </div>
              {tickers.length > 1 && (
                <select className="select-control" aria-label="Stock" value={filter} onChange={(e) => setOnly(e.target.value)}>
                  <option value="all">Every stock</option>
                  {tickers.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              )}
            </div>
            {rest.length ? list(rest) : <p className="muted">Everything here is waiting for your review above.</p>}
          </section>
        </>
      )}
    </div>
  );
}
