'use client';

import React, { useState } from 'react';
import { CheckCircle2, Mail } from 'lucide-react';

export function NewsletterBox() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus('submitting');
    setMessage('');
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), frequency: 'weekly' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus('error');
        setMessage(data.error || 'Could not subscribe right now.');
        return;
      }
      setStatus('done');
      setEmail('');
      setMessage(data.message || 'Subscribed to the Weekly Top 5 Pitches digest.');
    } catch {
      setStatus('error');
      setMessage('Network error. Please try again.');
    }
  }

  return (
    <div className="panel-light">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <Mail size={16} color="var(--accent-emerald)" />
        <h3 className="panel-title" style={{ margin: 0 }}>
          Weekly Top 5 Pitches
        </h3>
      </div>
      <p className="panel-sub">
        Get the 5 highest-conviction stocks surfaced by our autonomous engine every Sunday morning.
        Free forever.
      </p>
      {status === 'done' ? (
        <div
          className="pill pill-emerald"
          style={{ width: '100%', justifyContent: 'center', padding: '10px 12px', borderRadius: 8 }}
        >
          <CheckCircle2 size={15} />
          {message}
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@fund.com"
            className="input-control"
            aria-label="Email address for weekly stock pitches newsletter"
          />
          <button
            type="submit"
            className="btn btn-emerald"
            disabled={status === 'submitting'}
            style={{ width: '100%' }}
          >
            {status === 'submitting' ? 'Subscribing…' : 'Join Free Digest'}
          </button>
          {status === 'error' && (
            <div style={{ fontSize: 12, color: 'var(--accent-crimson)' }}>{message}</div>
          )}
        </form>
      )}
    </div>
  );
}
