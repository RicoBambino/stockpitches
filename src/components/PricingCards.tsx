'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Crown, ExternalLink, Sparkles } from 'lucide-react';
import { usePro } from '@/context/ProContext';

export function PricingCards() {
  const router = useRouter();
  const { isPro, authenticated, entitlement } = usePro();
  const [annual, setAnnual] = useState(true);
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function startCheckout(plan: 'pro' | 'founding') {
    if (!authenticated) {
      router.push('/login');
      return;
    }

    setLoadingPlan(plan);
    setNotice(null);
    try {
      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan,
          interval: annual ? 'year' : 'month',
        }),
      });
      const data = await res.json();
      if (data.requiresAuth) {
        router.push('/login');
        return;
      }
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setNotice(data.error || 'Stripe checkout is not enabled on this environment yet.');
    } catch {
      setNotice('Could not reach checkout endpoint.');
    } finally {
      setLoadingPlan(null);
    }
  }

  async function openBillingPortal() {
    setLoadingPlan('portal');
    setNotice(null);
    try {
      const res = await fetch('/api/stripe/portal', { method: 'POST' });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setNotice(data.error || 'Billing portal unavailable.');
    } catch {
      setNotice('Could not open billing portal.');
    } finally {
      setLoadingPlan(null);
    }
  }

  return (
    <div>
      {/* Founding Member Pre-Sale Banner */}
      <div
        className="panel-dark"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
          marginBottom: 24,
        }}
      >
        <div>
          <span className="pill pill-emerald" style={{ marginBottom: 6 }}>
            Founding Member Rate · First 100 Subscribers
          </span>
          <div style={{ fontSize: 18, fontWeight: 700, color: '#ffffff' }}>
            Lock in StockPitches Pro for $129/year ($10.75/mo — locked for life)
          </div>
          <div style={{ fontSize: 13.5, color: '#94a3b8' }}>
            Full Living Thesis claim tracking, &ldquo;Thesis Broken&rdquo; SEC filing alerts,
            Portfolio Radar, CSV exports, and Pro API access.
          </div>
        </div>
        <button
          type="button"
          className="btn btn-emerald"
          onClick={() => startCheckout('founding')}
          disabled={loadingPlan === 'founding'}
        >
          <Sparkles size={15} />
          {loadingPlan === 'founding'
            ? 'Opening Checkout…'
            : authenticated
              ? 'Claim Founding Rate — $129/yr'
              : 'Sign In to Claim $129/yr'}
        </button>
      </div>

      {/* Billing Cycle Toggle */}
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12 }}>
        <div className="billing-toggle" role="group" aria-label="Billing interval">
          <button
            type="button"
            className={`billing-toggle-btn ${!annual ? 'billing-toggle-btn-active' : ''}`}
            onClick={() => setAnnual(false)}
          >
            Monthly ($19/mo)
          </button>
          <button
            type="button"
            className={`billing-toggle-btn ${annual ? 'billing-toggle-btn-active' : ''}`}
            onClick={() => setAnnual(true)}
          >
            Annual ($179/yr · Save 21%)
          </button>
        </div>
      </div>

      {notice && (
        <div
          className="panel-light"
          style={{
            maxWidth: 680,
            margin: '18px auto 0',
            borderColor: '#f59e0b',
            background: '#fffbeb',
            fontSize: 13.5,
            textAlign: 'center',
          }}
        >
          {notice}
        </div>
      )}

      {/* Focused 2-Tier Pricing Grid */}
      <div className="pricing-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', maxWidth: 860, margin: '28px auto 0' }}>
        {/* Free Tier */}
        <div className="pricing-card">
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>Free Directory</div>
            <div className="pricing-price">
              $0
              <span style={{ fontSize: 15, fontFamily: 'var(--font-sans)', color: 'var(--text-muted)' }}>
                {' '}/ forever
              </span>
            </div>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', margin: 0 }}>
              Verified small- and mid-cap stock pitch search &amp; transparent performance tracking.
            </p>
            <ul className="pricing-features">
              {[
                'Search every human-verified stock pitch & verbatim excerpt',
                'Direct attribution links to original public sources',
                'Next-trading-day open returns vs. real IWM / SPY benchmarks',
                'Preview Claim #1 on every Living Thesis tracker',
                'Visible losing pitches & author sample-size transparency',
                'Free Weekly "Thesis Check" email digest (double opt-in)',
              ].map((feat) => (
                <li key={feat}>
                  <Check size={16} color="var(--accent-emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>
          <Link href="/" className="btn btn-secondary" style={{ width: '100%' }}>
            Browse Free Directory
          </Link>
        </div>

        {/* Pro Tier */}
        <div className="pricing-card pricing-card-featured">
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: 16 }}>StockPitches Pro</span>
              <span className="pill pill-emerald">Living Thesis Edge</span>
            </div>
            <div className="pricing-price" style={{ color: '#ffffff' }}>
              {annual ? '$179' : '$19'}
              <span style={{ fontSize: 15, fontFamily: 'var(--font-sans)', color: '#94a3b8' }}>
                {annual ? ' / year ($14.92/mo)' : ' / month'}
              </span>
            </div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0 }}>
              Built for active fundamental investors who want to know when a pitch&apos;s thesis breaks.
            </p>
            <ul className="pricing-features" style={{ color: '#e2e8f0' }}>
              {[
                'Full Living Thesis Tracker (all 3–5 SEC XBRL-checked claims)',
                'Instant "Thesis Broken" & Watchlist pitch email alerts',
                'Full "What Changed Since Pitch Open" fundamental diffs',
                'Portfolio CSV / Ticker Import Radar',
                'Unlimited Living Theses Leaderboard & 1-click CSV exports',
                'Authenticated Pro JSON API & AI-agent key access included',
              ].map((feat) => (
                <li key={feat}>
                  <Check size={16} color="#34d399" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          {isPro && entitlement.hasStripeCustomer ? (
            <button
              type="button"
              className="btn btn-emerald"
              style={{ width: '100%' }}
              disabled={loadingPlan === 'portal'}
              onClick={openBillingPortal}
            >
              <ExternalLink size={15} />
              Manage Subscription (Stripe Portal)
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-emerald"
              style={{ width: '100%' }}
              disabled={loadingPlan === 'pro'}
              onClick={() => startCheckout('pro')}
            >
              <Crown size={15} />
              {loadingPlan === 'pro'
                ? 'Opening Checkout…'
                : authenticated
                  ? `Start Pro — ${annual ? '$179/yr' : '$19/mo'}`
                  : 'Sign In to Subscribe'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
