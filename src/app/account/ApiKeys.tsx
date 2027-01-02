'use client';

import { useState } from 'react';
import type { ApiKeyRow } from '@/lib/api-keys';
import { formatDay, SITE_URL } from '@/lib/format';
import { CopyButton } from './CopyButton';
import styles from './account.module.css';

interface Props {
  initial: ApiKeyRow[];
  limit: number;
  dailyRequests: number;
}

export function ApiKeys({ initial, limit, dailyRequests }: Props) {
  const [keys, setKeys] = useState(initial);
  const [name, setName] = useState('');
  const [fresh, setFresh] = useState<{ id: string; key: string } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function send(url: string, init: RequestInit): Promise<Record<string, unknown> | null> {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json' } });
      const data = await res.json();
      if (res.ok) return data;
      setProblem(data.error ?? 'That did not work. Please try again.');
    } catch {
      setProblem('We could not reach the server. Please try again.');
    } finally {
      setBusy(false);
    }
    return null;
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const made = (await send('/api/keys', { method: 'POST', body: JSON.stringify({ name }) })) as
      | (ApiKeyRow & { key: string })
      | null;
    if (!made) return;
    const { key, ...row } = made;
    setKeys([row, ...keys]);
    setFresh({ id: row.id, key });
    setName('');
  }

  async function revoke(id: string) {
    if (!(await send(`/api/keys/${id}`, { method: 'DELETE' }))) return;
    setKeys(keys.filter((k) => k.id !== id));
    setConfirming(null);
    if (fresh?.id === id) setFresh(null);
  }

  const example = `curl -H "Authorization: Bearer ${fresh?.key ?? 'sp_live_...'}" \\\n  "${SITE_URL}/api/v1/calls?limit=5"`;
  const full = keys.length >= limit;

  return (
    <section className={`card ${styles.block}`}>
      <h2>API keys</h2>
      <p className={styles.text}>
        For your own scripts and tools. Up to {limit} keys, {dailyRequests.toLocaleString('en-US')} requests a day each.
      </p>

      {fresh && (
        <div className={styles.fresh} role="status">
          <strong>Copy your new key now</strong>
          <p className="small">We keep no readable copy, so this is the only time you will see it.</p>
          <code className={`mono ${styles.code}`}>{fresh.key}</code>
          <CopyButton text={fresh.key} label="Copy the key" className="btn btn-emerald" />
        </div>
      )}

      {keys.length > 0 && (
        <ul className={styles.keys}>
          {keys.map((k) => (
            <li key={k.id}>
              <div>
                <strong>{k.name}</strong>
                <span className="mono small">{k.prefix}…</span>
                <span className="muted small">
                  Made {formatDay(k.createdAt)}. {k.lastUsedAt ? `Last used ${formatDay(k.lastUsedAt)}.` : 'Not used yet.'}
                </span>
              </div>
              {confirming === k.id ? (
                <div className={styles.confirm}>
                  <button type="button" className={`btn ${styles.danger}`} disabled={busy} onClick={() => revoke(k.id)}>
                    Yes, revoke it
                  </button>
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setConfirming(null)}>
                    Keep it
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  aria-label={`Revoke ${k.name}`}
                  onClick={() => setConfirming(k.id)}
                >
                  Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {full ? (
        <p className="muted small">You have reached {limit} keys. Revoke one to make room.</p>
      ) : (
        <form onSubmit={create} className={styles.newKey}>
          <label className="field">
            Name for a new key
            <input
              className="input-control"
              value={name}
              maxLength={60}
              autoComplete="off"
              placeholder="My spreadsheet"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'One moment' : 'Create a key'}
          </button>
        </form>
      )}
      {problem && (
        <p className="down small" role="alert">
          {problem}
        </p>
      )}

      <h3>Try it</h3>
      <pre className={`mono ${styles.code}`} tabIndex={0} aria-label="Example request">
        {example}
      </pre>
      <CopyButton text={example} label="Copy the example" />
      <p className="muted small">
        You can also ask for <span className="mono">authors</span>, <span className="mono">events</span> and{' '}
        <span className="mono">setups</span>. Add <span className="mono">format=csv</span> for a spreadsheet.
      </p>
    </section>
  );
}
