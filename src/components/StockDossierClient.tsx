'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bookmark,
  Crown,
  ExternalLink,
  FileText,
  Lock,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { Company, Pitch } from '@/lib/types';
import {
  formatCurrency,
  formatDateShort,
  formatSignedPct,
} from '@/lib/format';
import { usePro } from '@/context/ProContext';
import { BenchmarkChart } from '@/components/Sparkline';

export function StockDossierClient({
  company,
  pitches,
}: {
  company: Company;
  pitches: Pitch[];
}) {
  const { isPro, isWatched, toggleWatchlist, dossierViewsRemaining, recordDossierView, setTier } =
    usePro();
  const [unlockedDossier, setUnlockedDossier] = useState(true);
  const watched = isWatched(company.ticker);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const allowed = recordDossierView(company.ticker);
      setUnlockedDossier(allowed);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company.ticker, isPro]);

  const showFullDossier = isPro || unlockedDossier;

  return (
    <>
      {/* Action Controls Row inside header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 18,
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${watched ? 'btn-emerald' : 'btn-secondary'}`}
            onClick={() => toggleWatchlist(company.ticker)}
          >
            <Bookmark size={14} fill={watched ? 'currentColor' : 'none'} />
            {watched ? 'Saved to Watchlist (Alerts On)' : 'Add to Watchlist & Alerts'}
          </button>
          <Link href="/best-stocks" className="btn btn-secondary btn-sm">
            Compare in Best Stocks Leaderboard
          </Link>
        </div>

        {!isPro && (
          <span className="pill pill-amber">
            Free Tier · {dossierViewsRemaining} full AI dossiers left this month
          </span>
        )}
      </div>

      {/* Two-Column Institutional Dossier Grid */}
      <div className="dossier-main-grid">
        <div>
          {/* Performance vs S&P 500 Benchmark Chart (Fey / Monarch pattern) */}
          <section className="dossier-card">
            <h2>Performance vs. S&amp;P 500 Benchmark</h2>
            <BenchmarkChart
              stockSeries={company.sparkline}
              stockLabel={`${company.name} (${company.ticker})`}
              alphaPct={company.avgAlphaPct}
            />
          </section>

          {/* Autonomous AI Synthesized Dossier (Metered for Free, Unlimited for Pro) */}
          <section className="dossier-card">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 10,
              }}
            >
              <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={17} color="var(--accent-emerald)" />
                Autonomous Research Dossier
              </h2>
              <span className="pill pill-emerald">Synthesized from {pitches.length} pitches</span>
            </div>

            <p style={{ margin: '0 0 18px', color: 'var(--text-secondary)', fontSize: 14.5 }}>
              {company.aiSummary}
            </p>

            {showFullDossier ? (
              <>
                <div className="debate-grid">
                  <div className="debate-col debate-bull">
                    <h3 style={{ color: 'var(--accent-emerald)' }}>
                      Bull Case Consensus ({company.longCount} Long)
                    </h3>
                    <ul className="debate-list">
                      {company.aiBullCase.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="debate-col debate-bear">
                    <h3 style={{ color: 'var(--accent-crimson)' }}>
                      Bear Case &amp; Counter-Arguments ({company.shortCount} Short)
                    </h3>
                    <ul className="debate-list">
                      {company.aiBearCase.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 16,
                    marginTop: 16,
                  }}
                >
                  <div className="pillar-box">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        fontWeight: 700,
                        fontSize: 13,
                        marginBottom: 8,
                      }}
                    >
                      <Zap size={14} color="var(--accent-emerald)" />
                      Key Catalysts Ahead
                    </div>
                    <ul className="debate-list">
                      {company.aiCatalysts.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="pillar-box">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        fontWeight: 700,
                        fontSize: 13,
                        marginBottom: 8,
                      }}
                    >
                      <ShieldAlert size={14} color="var(--accent-crimson)" />
                      Primary Thesis Risks
                    </div>
                    <ul className="debate-list">
                      {company.aiRisks.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </>
            ) : (
              <div className="pro-gate-wrap">
                <div className="debate-grid pro-blur" aria-hidden="true">
                  <div className="debate-col debate-bull">
                    <h3>Bull Case Consensus</h3>
                    <ul className="debate-list">
                      <li>Full multi-pitch bull synthesis and unit economics moat breakdown.</li>
                      <li>Capital allocation and reinvestment runway verified against filings.</li>
                    </ul>
                  </div>
                  <div className="debate-col debate-bear">
                    <h3>Bear Case &amp; Risk Matrix</h3>
                    <ul className="debate-list">
                      <li>Key valuation risks, competitive threats, and downside catalysts.</li>
                    </ul>
                  </div>
                </div>
                <div className="pro-gate-card">
                  <Lock size={22} color="var(--accent-emerald)" style={{ marginBottom: 8 }} />
                  <h3 style={{ margin: '0 0 8px' }}>
                    You&apos;ve used your 3 free AI Research Dossiers this month
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: 14, margin: '0 0 18px' }}>
                    Upgrade to StockPitches Pro ($29/mo or $249/yr) for unlimited synthesized
                    bull/bear dossiers, full Best Stocks rankings, and real-time pitch alerts.
                  </p>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <Link href="/pricing" className="btn btn-primary">
                      <Crown size={14} /> Upgrade to Pro
                    </Link>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setTier('pro')}
                    >
                      Preview Pro Unlock (Demo)
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Individual Attributed Stock Pitches */}
          <section className="dossier-card">
            <h2>
              Attributed Stock Pitches ({pitches.length})
            </h2>
            {pitches.map((pitch) => (
              <article key={pitch.id} className="pitch-card">
                <div className="pitch-card-head">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                      <span
                        className={`pill ${
                          pitch.stance === 'short'
                            ? 'pill-crimson'
                            : pitch.stance === 'watch'
                              ? 'pill-amber'
                              : 'pill-emerald'
                        }`}
                      >
                        {pitch.stance.toUpperCase()}
                      </span>
                      <span className="pill pill-outline">{pitch.sourceType}</span>
                      <span className="pill pill-neutral">{pitch.investmentStyle}</span>
                      {pitch.isPaywalledSource && (
                        <span className="pill pill-amber">Paywalled Source (Summary Only)</span>
                      )}
                    </div>
                    <h3 className="pitch-card-title">{pitch.title}</h3>
                    <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                      By{' '}
                      <Link
                        href={`/authors/${pitch.authorSlug}`}
                        style={{ fontWeight: 700, color: 'var(--text-primary)' }}
                      >
                        {pitch.authorName} · {pitch.authorFirm}
                      </Link>{' '}
                      on {formatDateShort(pitch.publishedAt)}
                    </div>
                  </div>
                  <a
                    href={pitch.canonicalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    Original Source <ExternalLink size={13} />
                  </a>
                </div>

                <div className="pitch-metrics-bar mono">
                  <span>
                    Entry:{' '}
                    <strong>{formatCurrency(pitch.priceAtPitch, company.currency)}</strong>
                  </span>
                  {pitch.targetPrice && (
                    <span>
                      Target:{' '}
                      <strong>{formatCurrency(pitch.targetPrice, company.currency)}</strong>
                    </span>
                  )}
                  <span>
                    Return Since Pitch:{' '}
                    <strong
                      style={{
                        color:
                          pitch.returnSincePitchPct >= 0
                            ? 'var(--accent-emerald)'
                            : 'var(--accent-crimson)',
                      }}
                    >
                      {formatSignedPct(pitch.returnSincePitchPct)}
                    </strong>
                  </span>
                  <span>
                    S&amp;P 500: <strong>{formatSignedPct(pitch.sp500ReturnPct)}</strong>
                  </span>
                  <span>
                    Alpha:{' '}
                    <strong
                      style={{
                        color:
                          pitch.alphaPct >= 0
                            ? 'var(--accent-emerald)'
                            : 'var(--accent-crimson)',
                      }}
                    >
                      {formatSignedPct(pitch.alphaPct)}
                    </strong>
                  </span>
                </div>

                <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
                  {pitch.summary}
                </p>
              </article>
            ))}
          </section>
        </div>

        {/* Right Column: 4-Pillar Conviction Audit + SEC Filings */}
        <aside>
          <div className="panel-dark" style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div
                  style={{
                    fontSize: 11,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: '#94a3b8',
                  }}
                >
                  StockPitches Conviction Score
                </div>
                <div className="mono" style={{ fontSize: 40, fontWeight: 700, color: '#ffffff' }}>
                  {company.convictionScore.toFixed(1)}
                  <span style={{ fontSize: 16, color: '#94a3b8' }}>/100</span>
                </div>
              </div>
              <span className="pill pill-emerald">{company.verdict}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 18 }}>
              {[
                { label: 'Pitch Consensus (30%)', val: company.consensusScore },
                { label: 'Author Alpha (25%)', val: company.authorAlphaScore },
                { label: 'Fundamental Quality (25%)', val: company.qualityScore },
                { label: 'Valuation Asymmetry (20%)', val: company.valuationScore },
              ].map((pillar) => (
                <div key={pillar.label}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12.5,
                      marginBottom: 4,
                    }}
                  >
                    <span style={{ color: '#cbd5e1' }}>{pillar.label}</span>
                    <span className="mono" style={{ fontWeight: 700, color: '#ffffff' }}>
                      {pillar.val}/100
                    </span>
                  </div>
                  <div className="bar-rank-track">
                    <div
                      className="bar-rank-fill"
                      style={{
                        width: `${pillar.val}%`,
                        background: pillar.val >= 75 ? '#10b981' : pillar.val >= 55 ? '#f59e0b' : '#f43f5e',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* SEC / Official Filings Card */}
          <div className="panel-light" style={{ marginBottom: 18 }}>
            <h3 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <FileText size={16} color="var(--accent-emerald)" />
              Verified Filing Highlights
            </h3>
            <p className="panel-sub">
              Grounded in SEC EDGAR / official exchange filings.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {company.secHighlights.map((hl, idx) => (
                <a
                  key={idx}
                  href={hl.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'block',
                    padding: 12,
                    borderRadius: 8,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span className="pill pill-outline mono">{hl.filingType}</span>
                    <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {hl.filedAt}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.45 }}>
                    {hl.headline}
                  </div>
                </a>
              ))}
            </div>
          </div>

          {/* Investment Themes SEO Cross-Links */}
          <div className="panel-light">
            <h3 className="panel-title">Related Research Collections</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <Link href={`/sectors/${company.sectorSlug}`} className="pill pill-outline">
                {company.sector} Pitches →
              </Link>
              <Link href={`/countries/${company.countrySlug}`} className="pill pill-outline">
                {company.country} Stocks →
              </Link>
              {company.themes.map((t) => (
                <Link key={t} href={`/themes/${t}`} className="pill pill-emerald">
                  #{t}
                </Link>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
