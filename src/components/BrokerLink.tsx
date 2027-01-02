'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Eye, KeyRound, Unplug } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import type { BrokerReading } from '@/lib/broker';
import { formatDay } from '@/lib/format';
import type { ParsedHolding } from '@/lib/holdings';
import styles from './BrokerLink.module.css';

interface Status {
  linked: boolean;
  isPro: boolean;
  lastRead: string | null;
}

const TROUBLE = 'We could not reach the server. Please try again.';
/** A first connection can take a broker a minute or so to send. */
const LOOKS = 8;
const PAUSE_MS = 6000;

async function ask<T>(method: string): Promise<T> {
  const res = await fetch('/api/broker', { method, cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

const PROMISES = [
  [Eye, 'We can only look', 'Reading what you hold is all we ask for. Nobody can trade or move money with it.'],
  [
    KeyRound,
    'Your password stays with your broker',
    'You sign in through SnapTrade, a service brokers work with. We never see your password.',
  ],
  [Unplug, 'Cut it whenever you like', 'One press ends the connection. Your list of stocks stays.'],
] as const;

const list = (tickers: string[]) =>
  tickers.length > 12 ? `${tickers.slice(0, 12).join(', ')} and ${tickers.length - 12} more` : tickers.join(', ');

/** The reader's stocks from their own broker. Shown first, saved only when they say so. */
export function BrokerLink() {
  const { authenticated, isPro, ready, portfolio, addPositions } = usePro();
  const [status, setStatus] = useState<Status | null>(null);
  const [reading, setReading] = useState<BrokerReading | null>(null);
  const [busy, setBusy] = useState<'open' | 'read' | 'cut' | null>(null);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const stopped = useRef(false);

  const run = useCallback(async (what: 'open' | 'read' | 'cut', work: () => Promise<void>) => {
    setBusy(what);
    setNote(null);
    try {
      await work();
    } catch (err) {
      setNote({ bad: true, text: (err instanceof Error && err.message) || TROUBLE });
    }
    setBusy(null);
  }, []);

  const read = useCallback(
    () =>
      run('read', async () => {
        for (let look = 1; look <= LOOKS && !stopped.current; look++) {
          const found = await ask<BrokerReading>('PUT');
          if (!found.accounts)
            return setNote({ bad: false, text: 'No broker is connected yet. You can start again whenever you like.' });
          if (!found.waiting || look === LOOKS) {
            setStatus((s) => s && { ...s, lastRead: new Date().toISOString() });
            setReading(found);
            setNote(
              found.waiting
                ? { bad: false, text: 'Your broker is still sending. Read again in a few minutes to get the rest.' }
                : null
            );
            return;
          }
          setNote({ bad: false, text: 'Your broker is sending your stocks. This can take a minute.' });
          await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
        }
      }),
    [run]
  );

  useEffect(() => {
    if (!ready || !authenticated) return;
    stopped.current = false;
    (async () => {
      const now = await ask<Status>('GET').catch(() => null);
      if (stopped.current || !now) return;
      setStatus(now);
      const back = new URLSearchParams(window.location.search);
      if (back.get('broker') !== 'back') return;
      // Taken out of the address, so that a reload does not start this again.
      window.history.replaceState(null, '', window.location.pathname);
      if (back.get('status') === 'ERROR')
        setNote({ bad: true, text: 'Your broker did not finish the connection. Please try again.' });
      else if (now.linked && now.isPro && back.get('status') !== 'ABANDONED') await read();
    })();
    return () => {
      stopped.current = true;
    };
  }, [ready, authenticated, read]);

  if (!ready) return null;
  const mayConnect = authenticated ? (status?.isPro ?? isPro) : false;
  const connected = Boolean(status?.linked && (status.lastRead || reading));

  const held = new Map(portfolio.positions.map((p) => [p.ticker, p]));
  const isNew = (h: ParsedHolding) => !held.has(h.ticker);
  const changed = (h: ParsedHolding) => {
    const p = held.get(h.ticker);
    return p !== undefined && (p.shares !== h.shares || (h.costBasis !== null && p.costBasis !== h.costBasis));
  };
  const fresh = reading?.holdings.filter(isNew) ?? [];
  const other = reading?.holdings.filter(changed) ?? [];

  const open = () =>
    run('open', async () => {
      window.location.href = (await ask<{ url: string }>('POST')).url;
    });

  return (
    <section className={`card ${styles.broker}`} aria-labelledby="broker-title">
      <div className={styles.head}>
        <h2 id="broker-title">{connected ? 'Your broker is connected' : 'Bring in your stocks from your broker'}</h2>
        {connected && status?.lastRead && <p className="muted small">Last read {formatDay(status.lastRead)}. Read only.</p>}
      </div>

      {!connected && (
        <ul className={styles.promises}>
          {PROMISES.map(([Icon, title, text]) => (
            <li key={title}>
              <Icon size={18} aria-hidden="true" />
              <div>
                <strong>{title}</strong>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {reading && (
        <div className={styles.found}>
          <p>
            <strong>
              {reading.holdings.length
                ? `We found ${reading.holdings.length} ${reading.holdings.length === 1 ? 'stock' : 'stocks'} in ${reading.accounts - reading.unread} ${reading.accounts - reading.unread === 1 ? 'account' : 'accounts'}.`
                : reading.unread === reading.accounts
                  ? 'Your broker does not share what is in this account.'
                  : 'We found no US shares in there.'}
            </strong>
          </p>
          {reading.unread > 0 && (
            <p className="muted small">
              {reading.unread} {reading.unread === 1 ? 'account' : 'accounts'} could not be read, which is common for workplace plans.
              You can add those stocks by hand or from a file.
            </p>
          )}
          {fresh.length > 0 && <p>New here: {list(fresh.map((h) => h.ticker))}.</p>}
          {other.length > 0 && <p>Different shares or cost: {list(other.map((h) => h.ticker))}.</p>}
          {reading.holdings.length > 0 && !fresh.length && !other.length && <p>Your list here already matches.</p>}
          {reading.leftOut > 0 && (
            <p className="muted small">
              We left out {reading.leftOut} {reading.leftOut === 1 ? 'holding' : 'holdings'} we do not follow, such as funds,
              options and foreign shares.
            </p>
          )}
          {(fresh.length > 0 || other.length > 0) && (
            <div className={styles.actions}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const { skipped } = addPositions([...fresh, ...other]);
                  setReading(null);
                  setNote({
                    bad: false,
                    text: skipped ? `Saved. ${skipped} did not fit in your list.` : 'Saved to your portfolio.',
                  });
                }}
              >
                Update my portfolio
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setReading(null)}>
                Leave it as it is
              </button>
            </div>
          )}
          <p className="muted small">Stocks you added here yourself always stay, also when this broker does not have them.</p>
        </div>
      )}

      <div className={styles.actions}>
        {!authenticated && (
          <Link href="/login?next=/portfolio" className="btn btn-primary">
            Sign in to connect
          </Link>
        )}
        {authenticated && !mayConnect && (
          <Link href="/pricing" className="btn btn-emerald">
            Connecting comes with Pro
          </Link>
        )}
        {mayConnect && !reading && (
          <button
            type="button"
            className={connected ? 'btn btn-secondary' : 'btn btn-primary'}
            disabled={busy !== null}
            onClick={connected ? read : open}
          >
            {busy === 'open' ? 'Opening' : busy === 'read' ? 'Reading' : connected ? 'Read again' : 'Connect my broker'}
          </button>
        )}
        {mayConnect && status?.linked && !connected && !reading && (
          <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={read}>
            I did connect, read my stocks
          </button>
        )}
        {mayConnect && connected && !reading && (
          <button type="button" className="btn btn-ghost" disabled={busy !== null} onClick={open}>
            Add another broker
          </button>
        )}
        {status?.linked && (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy !== null}
            onClick={() =>
              run('cut', async () => {
                await ask('DELETE');
                setStatus((s) => s && { ...s, linked: false, lastRead: null });
                setReading(null);
                setNote({ bad: false, text: 'Disconnected. Your list of stocks is still here.' });
              })
            }
          >
            Disconnect
          </button>
        )}
      </div>
      <p className={`small ${note?.bad ? 'down' : 'muted'}`} role="status">
        {note?.text}
      </p>
    </section>
  );
}
