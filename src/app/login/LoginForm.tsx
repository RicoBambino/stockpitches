'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { usePro } from '@/context/ProContext';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { safeNext } from './safe-next';
import styles from './login.module.css';

type State = { kind: 'idle' | 'sending' | 'sent' } | { kind: 'error'; message: string };

const BAD_LINK = 'That sign-in link has expired or was opened in another browser. Ask for a new one here.';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { authenticated } = usePro();
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState('');
  const [state, setState] = useState<State>(params.has('error') ? { kind: 'error', message: BAD_LINK } : { kind: 'idle' });

  useEffect(() => {
    if (authenticated) router.replace(next);
  }, [authenticated, next, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    setState({ kind: 'sending' });
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (!error) return setState({ kind: 'sent' });
    setState({
      kind: 'error',
      message:
        error.status === 429
          ? 'A link was asked for only a moment ago. Please wait a minute and try again.'
          : 'We could not send the link. Please check the address and try again.',
    });
  }

  if (state.kind === 'sent') {
    return (
      <div className={styles.sent} role="status">
        <h2>Check your inbox</h2>
        <p>
          We sent a sign-in link to <strong className={styles.address}>{email.trim()}</strong>. Open it in this same browser and
          you are in.
        </p>
        <p className="muted small">Nothing after a few minutes? Look in your spam folder, or try again.</p>
        <button type="button" className="btn btn-secondary" onClick={() => setState({ kind: 'idle' })}>
          Use another address
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className={styles.form}>
      {state.kind === 'error' && (
        <p className="down small" role="alert">
          {state.message}
        </p>
      )}
      <label className="field">
        Email address
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="input-control"
        />
      </label>
      <button type="submit" className="btn btn-primary" disabled={state.kind === 'sending'}>
        {state.kind === 'sending' ? 'Sending' : 'Email me a sign-in link'}
      </button>
    </form>
  );
}
