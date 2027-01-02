'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import { MIN_SESSIONS_TO_SCORE } from '@/engine/calls';
import { computeTrackRecord, MIN_CALLS_TO_RANK } from '@/engine/track-record';
import { formatDay } from '@/lib/format';
import { PRO_LIMITS } from '@/lib/plans';
import { loggedLate, type OwnCallResult } from '@/lib/own-calls';
import type { OwnCall, StockOption } from '@/lib/portfolio';
import { findStock, StockPicker } from '@/components/StockPicker';
import { HitRate, Pct, Side } from '@/components/ui';
import styles from './MyCalls.module.css';

/** The reader's own calendar day, not the one in London. */
const today = () => new Date().toLocaleDateString('en-CA');

function resultText(call: OwnCall, r: OwnCallResult | undefined): string | null {
  if (!r) return 'Scoring';
  if (r.status === 'no_prices') return 'Made before our price history begins';
  if (r.status === 'waiting') return call.closedOn ? 'Closed before the next market open' : 'Starts at the next market open';
  if (r.status === 'too_new') {
    return call.closedOn ? `Closed before ${MIN_SESSIONS_TO_SCORE} sessions` : `Counts after ${MIN_SESSIONS_TO_SCORE} sessions, now at ${r.sessions}`;
  }
  return null;
}

function AddCall({ stocks }: { stocks: StockOption[] }) {
  const { addCall, limits } = usePro();
  const [text, setText] = useState('');
  const [direction, setDirection] = useState<'long' | 'short'>('long');
  const [openedOn, setOpenedOn] = useState(today);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<React.ReactNode>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const stock = findStock(stocks, text);
    if (!stock) {
      setMessage('We do not have prices for that one, so we could not score it. Pick a stock from the list.');
      return;
    }
    const result = addCall({ ticker: stock.ticker, direction, openedOn, closedOn: null, reason: reason.trim() });
    if (result === 'added') {
      setText('');
      setReason('');
      setOpenedOn(today());
      setMessage(`${stock.ticker} is on your record.`);
    } else if (result === 'exists') setMessage('That call is already on your record.');
    else {
      setMessage(
        <>
          Free accounts keep {limits.calls} calls.{' '}
          <Link href="/pricing" className="text-link">
            Pro keeps {PRO_LIMITS.calls}
          </Link>
        </>
      );
    }
  }

  return (
    <form onSubmit={submit} className={`card ${styles.add}`}>
      <StockPicker label="Stock" stocks={stocks} value={text} onChange={setText} />
      <div className="field">
        <span id="side-label">You think it will</span>
        <div className="segmented" role="group" aria-labelledby="side-label">
          <button type="button" aria-pressed={direction === 'long'} onClick={() => setDirection('long')}>
            Beat the index
          </button>
          <button type="button" aria-pressed={direction === 'short'} onClick={() => setDirection('short')}>
            Fall behind
          </button>
        </div>
      </div>
      <label className="field">
        Decided on
        <input
          className="input-control"
          type="date"
          required
          max={today()}
          value={openedOn}
          onChange={(e) => setOpenedOn(e.target.value)}
        />
      </label>
      <label className={`field ${styles.reason}`}>
        Why, in a sentence
        <input
          className="input-control"
          maxLength={500}
          placeholder="So you can check your thinking later"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <button type="submit" className="btn btn-primary" disabled={!text.trim() || !openedOn}>
        Add call
      </button>
      {message && (
        <p className={`small ${styles.message}`} role="status">
          {message}
        </p>
      )}
    </form>
  );
}

export function MyCalls({ stocks, scores }: { stocks: StockOption[]; scores: number[] }) {
  const { portfolio, ready, updateCall, removeCall } = usePro();
  const [answer, setAnswer] = useState<Map<string, OwnCallResult> | 'failed' | null>(null);
  const byTicker = useMemo(() => new Map(stocks.map((s) => [s.ticker, s])), [stocks]);
  // The reason is the reader's own note and plays no part in the score, so it stays here.
  const asked = JSON.stringify({ calls: portfolio.calls.map((c) => ({ ...c, reason: '' })) });
  const empty = portfolio.calls.length === 0;

  useEffect(() => {
    if (!ready || empty) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch('/api/my-calls', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: asked,
          signal: controller.signal,
        });
        if (!res.ok) throw new Error();
        const { results } = (await res.json()) as { results: OwnCallResult[] };
        setAnswer(new Map(results.map((r) => [r.id, r])));
      } catch {
        if (!controller.signal.aborted) setAnswer('failed');
      }
    })();
    return () => controller.abort();
  }, [asked, empty, ready]);

  if (!ready) return <div className="card muted">Opening your record</div>;

  const results = answer instanceof Map ? answer : new Map<string, OwnCallResult>();
  const record = computeTrackRecord(
    'me',
    portfolio.calls.flatMap((c) => {
      const r = results.get(c.id);
      return r?.status === 'scored'
        ? [
            {
              authorId: 'me',
              status: 'scored' as const,
              alphaPct: r.alphaPct,
              returnPct: r.returnPct,
              horizons: {},
              ticker: c.ticker,
              companySlug: byTicker.get(c.ticker)?.slug ?? '',
            },
          ]
        : [];
    }),
    []
  );
  const rank = scores.filter((s) => s > (record.skillScore ?? -Infinity)).length + 1;
  const late = portfolio.calls.filter(loggedLate).length;
  const calls = [...portfolio.calls].sort((a, b) => b.openedOn.localeCompare(a.openedOn));

  return (
    <div className={styles.desk}>
      <AddCall stocks={stocks} />

      {empty ? (
        <div className="empty">
          No calls yet. Add the last thing you bought. After {MIN_SESSIONS_TO_SCORE} trading days it gets its first score.
        </div>
      ) : (
        <>
          <dl className="figures">
            <div>
              <dt>Average versus the index</dt>
              <dd>
                <Pct value={record.avgAlphaPct} />
                <small>
                  {record.scoredCalls} of {portfolio.calls.length} scored
                </small>
              </dd>
            </div>
            <div>
              <dt>Beat the index</dt>
              <dd>
                <HitRate record={record} />
                {record.hitRatePct !== null && (
                  <small>
                    probably between {record.hitRateLowPct}% and {record.hitRateHighPct}%
                  </small>
                )}
              </dd>
            </div>
            <div>
              <dt>On our scoreboard</dt>
              <dd>
                {record.scoredCalls >= MIN_CALLS_TO_RANK ? (
                  <>
                    {rank} of {scores.length + 1}
                    <small>
                      where you would <Link href="/authors" className="text-link">rank</Link>, seen only by you
                    </small>
                  </>
                ) : (
                  <>
                    <span className="muted">Not yet</span>
                    <small>needs {MIN_CALLS_TO_RANK} scored calls</small>
                  </>
                )}
              </dd>
            </div>
          </dl>
          {late > 0 && (
            <p className="muted small">
              {late === 1 ? 'One call was' : `${late} calls were`} added days after the decision. It is easy to remember the
              winners, so trust the ones you write down on time.
            </p>
          )}
          {answer === 'failed' && <p className="down">We could not score your calls just now. They are saved. Reload to try again.</p>}

          <ul className={styles.calls}>
            {calls.map((c) => {
              const r = results.get(c.id);
              const pending = answer === 'failed' ? 'Not scored just now' : resultText(c, r);
              const stock = byTicker.get(c.ticker);
              return (
                <li key={c.id} className="card">
                  <div className={styles.what}>
                    <p>
                      {stock ? (
                        <Link href={`/stocks/${stock.slug}`} className={styles.name}>
                          <span className="ticker-badge">{c.ticker}</span> {stock.name}
                        </Link>
                      ) : (
                        <span className="ticker-badge">{c.ticker}</span>
                      )}{' '}
                      <Side direction={c.direction} />
                    </p>
                    {c.reason && <p className={styles.why}>{c.reason}</p>}
                    <p className="muted small">
                      Decided {formatDay(c.openedOn)}
                      {c.closedOn && `, closed ${formatDay(c.closedOn)}`}
                      {loggedLate(c) && <span className={styles.late}>Added later</span>}
                    </p>
                  </div>
                  <div className={styles.score}>
                    {pending ? (
                      <span className="muted small">{pending}</span>
                    ) : (
                      <>
                        <strong>
                          <Pct value={r!.alphaPct} />
                        </strong>
                        <span className="muted small">
                          vs {r!.benchmark}. Your side made <Pct value={r!.returnPct} />
                        </span>
                      </>
                    )}
                  </div>
                  <div className={styles.actions}>
                    {!c.closedOn && c.openedOn < today() && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateCall(c.id, { closedOn: today() })}>
                        Close it
                      </button>
                    )}
                    {c.closedOn && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => updateCall(c.id, { closedOn: null })}>
                        Reopen
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.icon}
                      aria-label={`Remove your ${c.direction} on ${c.ticker}`}
                      onClick={() => removeCall(c.id)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="muted small">
            Close a call when you change your mind, and the score stops there.{' '}
            <Link href="/methodology" className="text-link">
              How scoring works
            </Link>
          </p>
        </>
      )}
    </div>
  );
}
