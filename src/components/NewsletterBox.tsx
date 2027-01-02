'use client';

import { useState } from 'react';
import styles from './NewsletterBox.module.css';

export function NewsletterBox() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<{ kind: 'idle' | 'sending' | 'done' | 'error'; message?: string }>({ kind: 'idle' });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState({ kind: 'sending' });
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), frequency: 'weekly' }),
      });
      const data = await res.json();
      setState(
        res.ok
          ? { kind: 'done', message: data.message ?? 'Check your inbox for a confirmation link.' }
          : { kind: 'error', message: data.error ?? 'That did not go through. Please try again.' }
      );
    } catch {
      setState({ kind: 'error', message: 'We could not reach the server. Please try again.' });
    }
  }

  return (
    <section className={styles.box} aria-labelledby="brief-heading">
      <div>
        <h2 id="brief-heading" className="display">
          The week in pitches, every Sunday
        </h2>
        <p>New calls, checks that failed, and what insiders bought. Free, one email a week, and you can leave in one click.</p>
      </div>
      {state.kind === 'done' ? (
        <p className={styles.done} role="status">
          {state.message}
        </p>
      ) : (
        <form onSubmit={submit}>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            aria-label="Email address"
            className="input-control"
          />
          <button type="submit" className="btn btn-emerald" disabled={state.kind === 'sending'}>
            {state.kind === 'sending' ? 'Sending' : 'Get the brief'}
          </button>
          {state.kind === 'error' && (
            <p className="down small" role="alert">
              {state.message}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
