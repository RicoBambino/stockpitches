'use client';

import React, { useState } from 'react';
import { Check, Crown, Sparkles } from 'lucide-react';
import { usePro } from '@/context/ProContext';

export function PricingCards() {
  const { tier, setTier } = usePro();
  const [annual, setAnnual] = useState(true);
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function startCheckout(plan: 'pro' | 'founding' | 'institutional') {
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
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      // Graceful preview unlock when Stripe keys are not yet configured in .env.local
      if (data.demoMode) {
        const nextTier = plan === 'institutional' ? 'institutional' : 'pro';
        setTier(nextTier);
        setNotice(
          `Stripe keys are not configured yet — activated ${nextTier.toUpperCase()} Preview Mode locally so you can test every paid feature immediately.`
        );
      } else {
        setNotice(data.error || 'Unable to start checkout.');
      }
    } catch {
      setNotice('Could not reach checkout endpoint.');
    } finally {
      setLoadingPlan(null);
    }
  }

  return (
    <div>
      {/* Founding Member Banner */}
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
            Launch Offer · First 100 Founding Members
          </span>
          <div style={{ fontSize: 18, fontWeight: 700, color: '#ffffff' }}>
            Lock in StockPitches Pro for $149/year for life (57% off monthly)
          </div>
          <div style={{ fontSize: 13.5, color: '#94a3b8' }}>
            Full Best Stocks leaderboard, unlimited AI dossiers, author alpha leaderboards, and
            real-time pitch alerts.
          </div>
        </div>
        <button
          type="button"
          className="btn btn-emerald"
          onClick={() => startCheckout('founding')}
          disabled={loadingPlan === 'founding'}
        >
          <Sparkles size={15} />
          {loadingPlan === 'founding' ? 'Redirecting…' : 'Claim Founding Rate — $149/yr'}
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
            Monthly
          </button>
          <button
            type="button"
            className={`billing-toggle-btn ${annual ? 'billing-toggle-btn-active' : ''}`}
            onClick={() => setAnnual(true)}
          >
            Annual (Save 28%)
          </button>
        </div>
      </div>

      {notice && (
        <div
          className="panel-light"
          style={{
            maxWidth: 720,
            margin: '18px auto 0',
            borderColor: '#a7f3d0',
            background: '#ecfdf5',
            fontSize: 13.5,
            textAlign: 'center',
          }}
        >
          {notice}
        </div>
      )}

      {/* 3-Tier Cards (Exa + Slash inspired editorial hierarchy) */}
      <div className="pricing-grid">
        {/* Free Tier */}
        <div className="pricing-card">
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>Free Directory</div>
            <div className="pricing-price">
              $0<span style={{ fontSize: 15, fontFamily: 'var(--font-sans)', color: 'var(--text-muted)' }}> / month</span>
            </div>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', margin: 0 }}>
              Open global pitch directory and SEO research hub—free forever.
            </p>
            <ul className="pricing-features">
              {[
                'Full searchable global stock pitch database',
                'Filter by country, sector, stance, and theme',
                'Top 5 Best Stocks Conviction Leaderboard preview',
                '3 full AI Bull vs. Bear Research Dossiers / month',
                'Direct attribution links to original public sources',
                'Weekly Top 5 Pitches email digest',
              ].map((feat) => (
                <li key={feat}>
                  <Check size={16} color="var(--accent-emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: '100%' }}
            onClick={() => setTier('free')}
          >
            {tier === 'free' ? 'Current Plan' : 'Switch to Free'}
          </button>
        </div>

        {/* Pro Tier (Featured) */}
        <div className="pricing-card pricing-card-featured">
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: 16 }}>Pro Research</span>
              <span className="pill pill-emerald">Most Popular</span>
            </div>
            <div className="pricing-price" style={{ color: '#ffffff' }}>
              {annual ? '$249' : '$29'}
              <span style={{ fontSize: 15, fontFamily: 'var(--font-sans)', color: '#94a3b8' }}>
                {annual ? ' / year ($20.75/mo)' : ' / month'}
              </span>
            </div>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0 }}>
              Replaces 5+ investing newsletters with live conviction rankings &amp; alpha tracking.
            </p>
            <ul className="pricing-features" style={{ color: '#e2e8f0' }}>
              {[
                'Full Autonomous Best Stocks Conviction Leaderboard',
                'Unlimited AI Bull vs. Bear Research Dossiers',
                'Live Return-Since-Pitch & S&P 500 Alpha tracking',
                'Verified Fund Manager & Author Alpha Leaderboards',
                'Custom Watchlists & Real-Time Pitch Alerts',
                'Screener Presets & 1-Click CSV Data Exports',
              ].map((feat) => (
                <li key={feat}>
                  <Check size={16} color="#34d399" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            className="btn btn-emerald"
            style={{ width: '100%' }}
            disabled={loadingPlan === 'pro'}
            onClick={() => startCheckout('pro')}
          >
            <Crown size={15} />
            {tier === 'pro'
              ? 'Pro Active'
              : loadingPlan === 'pro'
                ? 'Opening Checkout…'
                : 'Start Pro Membership'}
          </button>
        </div>

        {/* Institutional / API Tier */}
        <div className="pricing-card">
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>Institutional &amp; API</div>
            <div className="pricing-price">
              {annual ? '$899' : '$99'}
              <span style={{ fontSize: 15, fontFamily: 'var(--font-sans)', color: 'var(--text-muted)' }}>
                {annual ? ' / year' : ' / month'}
              </span>
            </div>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', margin: 0 }}>
              For buy-side analysts, family offices, and quantamental research desks.
            </p>
            <ul className="pricing-features">
              {[
                'Everything in Pro Research',
                'JSON REST API access (/api/v1/pitches)',
                'Bulk historical pitch & conviction score exports',
                'Custom RSS / Substack / Fund Letter feed onboarding',
                'Up to 5 team analyst seats included',
                'Priority webhook alerts for 13D activist spikes',
              ].map((feat) => (
                <li key={feat}>
                  <Check size={16} color="var(--accent-emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={loadingPlan === 'institutional'}
            onClick={() => startCheckout('institutional')}
          >
            {tier === 'institutional'
              ? 'Institutional Active'
              : loadingPlan === 'institutional'
                ? 'Opening Checkout…'
                : 'Start Institutional Plan'}
          </button>
        </div>
      </div>
    </div>
  );
}
