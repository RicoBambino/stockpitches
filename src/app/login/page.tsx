'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Lock, Mail } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function handleMagicLink(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setStatus('error');
      setMessage('Supabase Auth is not configured on this environment yet.');
      return;
    }

    setStatus('sending');
    setMessage('');
    const redirectTo = `${window.location.origin}/auth/callback`;
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo },
    });

    if (error) {
      setStatus('error');
      setMessage(error.message);
      return;
    }

    setStatus('sent');
    setMessage('Magic sign-in link sent. Check your inbox to complete sign-in.');
  }

  return (
    <div className="container page-shell" style={{ maxWidth: 480 }}>
      <div className="dossier-header-card" style={{ padding: 32 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <Lock size={16} color="var(--accent-emerald)" />
          <span className="hero-eyebrow" style={{ marginBottom: 0 }}>
            Account Access
          </span>
        </div>
        <h1 className="dossier-title" style={{ fontSize: 32, marginTop: 4 }}>
          Sign in to StockPitches.com
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 22 }}>
          Enter your email for a passwordless magic sign-in link. Your subscription tier and
          watchlists are verified server-side via Supabase Auth.
        </p>

        {status === 'sent' ? (
          <div
            className="pill pill-emerald"
            style={{ width: '100%', padding: '12px 14px', borderRadius: 8, justifyContent: 'center' }}
          >
            <CheckCircle2 size={16} />
            {message}
          </div>
        ) : (
          <form onSubmit={handleMagicLink} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label htmlFor="login-email" style={{ fontSize: 13, fontWeight: 600 }}>
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="input-control"
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={status === 'sending'}
              style={{ width: '100%', marginTop: 4 }}
            >
              <Mail size={15} />
              {status === 'sending' ? 'Sending Magic Link…' : 'Send Magic Sign-In Link'}
            </button>
            {status === 'error' && (
              <div style={{ fontSize: 13, color: 'var(--accent-crimson)' }}>{message}</div>
            )}
          </form>
        )}

        <div style={{ marginTop: 22, paddingTop: 16, borderTop: '1px solid var(--border-hairline)', fontSize: 12.5, color: 'var(--text-muted)' }}>
          By signing in, you agree to our{' '}
          <Link href="/terms" style={{ textDecoration: 'underline' }}>Terms</Link>,{' '}
          <Link href="/privacy" style={{ textDecoration: 'underline' }}>Privacy Policy</Link>, and{' '}
          <Link href="/disclaimer" style={{ textDecoration: 'underline' }}>Research Disclaimer</Link>.
        </div>
      </div>
    </div>
  );
}
