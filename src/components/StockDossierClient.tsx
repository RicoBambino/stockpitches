'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  FileText,
  Lock,
  Quote,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { ClaimStatus, Company, Pitch, ThesisClaim } from '@/lib/types';
import { formatCurrency, formatDateShort, formatSignedPct } from '@/lib/format';
import { usePro } from '@/context/ProContext';
import { BenchmarkChart, type AlignedBenchmarkPoint } from '@/components/Sparkline';

function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
  if (status === 'on_track' || status === 'achieved') {
    return (
      <span className="pill pill-emerald">
        <CheckCircle2 size={12} />
        {status === 'achieved' ? 'ACHIEVED' : 'ON TRACK'}
      </span>
    );
  }
  if (status === 'broken') {
    return (
      <span className="pill pill-crimson">
        <XCircle size={12} />
        BROKEN
      </span>
    );
  }
  if (status === 'watch') {
    return (
      <span className="pill pill-amber">
        <AlertTriangle size={12} />
        WATCH
      </span>
    );
  }
  return (
    <span className="pill pill-neutral">
      <Clock size={12} />
      UNRESOLVED
    </span>
  );
}

export function StockDossierClient({
  company,
  pitches,
  claims,
  totalClaimsCount,
  isProServer,
  benchmarkSeries,
}: {
  company: Company;
  pitches: Pitch[];
  claims: ThesisClaim[];
  totalClaimsCount: number;
  isProServer: boolean;
  benchmarkSeries: AlignedBenchmarkPoint[];
}) {
  const { isWatched, toggleWatchlist } = usePro();
  const watched = isWatched(company.ticker);
  const leadPitch = pitches[0];
  const hiddenClaimsCount = Math.max(0, totalClaimsCount - claims.length);

  return (
    <>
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
            {watched ? 'In Portfolio Radar (Thesis Alerts On)' : 'Track in Portfolio Radar'}
          </button>
          <Link href="/methodology" className="btn btn-secondary btn-sm">
            Return &amp; Filing Methodology
          </Link>
        </div>

        {!isProServer && hiddenClaimsCount > 0 && (
          <Link href="/pricing" className="pill pill-amber">
            Free Preview · {hiddenClaimsCount} more SEC-checked claims in Pro ($19/mo)
          </Link>
        )}
      </div>

      <div className="dossier-main-grid">
        <div>
          {/* 1. Real Aligned Daily Benchmark Chart (Zero Synthetic Sine Wave!) */}
          <section className="dossier-card">
            <h2>
              Real Daily Performance vs. {company.benchmarkTicker} (Since T+1 Open)
            </h2>
            <BenchmarkChart
              series={benchmarkSeries}
              stockLabel={`${company.name} (${company.ticker})`}
              benchmarkLabel={company.benchmarkTicker}
            />
          </section>

          {/* 2. Living Thesis Tracker (Core Differentiator) */}
          <section className="dossier-card">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 12,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <h2 style={{ margin: 0 }}>Living Thesis Tracker: Is This Pitch Still True?</h2>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                  Falsifiable claims extracted from the pitch and evaluated automatically against
                  official SEC EDGAR XBRL filings.
                </div>
              </div>
              {leadPitch && (
                <span
                  className={`pill ${
                    leadPitch.thesisHealth === 'broken'
                      ? 'pill-crimson'
                      : leadPitch.thesisHealth === 'intact' ||
                          leadPitch.thesisHealth === 'played_out'
                        ? 'pill-emerald'
                        : 'pill-amber'
                  }`}
                >
                  Thesis Health: {leadPitch.thesisHealth.replace('_', ' ').toUpperCase()}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {claims.map((claim) => (
                <div key={claim.id} className="pitch-card" style={{ marginBottom: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 12,
                      marginBottom: 6,
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                      #{claim.claimOrder}. {claim.statement}
                    </div>
                    <ClaimStatusBadge status={claim.status} />
                  </div>

                  {claim.latestEvidenceSummary && (
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 6 }}>
                      <strong>SEC Filing Evidence:</strong> {claim.latestEvidenceSummary}
                    </div>
                  )}

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 8,
                      fontSize: 12,
                      color: 'var(--text-muted)',
                    }}
                  >
                    <span className="mono">
                      Type: {claim.claimType}
                      {claim.latestObservedValue !== null
                        ? ` · Observed: ${claim.latestObservedValue}`
                        : ''}
                      {claim.targetValue !== null && claim.operator
                        ? ` · Threshold: ${claim.operator} ${claim.targetValue}`
                        : ''}
                    </span>
                    {claim.latestFilingUrl && (
                      <a
                        href={claim.latestFilingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="section-link"
                        style={{ fontSize: 12 }}
                      >
                        Verify SEC Filing ({claim.latestFilingDate ?? 'EDGAR'}){' '}
                        <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Server-Side Redacted Pro Gate (hidden claims are NEVER sent in page source) */}
            {hiddenClaimsCount > 0 && (
              <div className="pro-gate-card" style={{ marginTop: 16, marginBottom: 0 }}>
                <Lock size={20} color="var(--accent-emerald)" style={{ marginBottom: 6 }} />
                <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>
                  {hiddenClaimsCount} more SEC-evaluated thesis{' '}
                  {hiddenClaimsCount === 1 ? 'claim' : 'claims'} locked for Pro members
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: 13.5, margin: '0 0 14px' }}>
                  Upgrade to StockPitches Pro ($19/mo or $179/yr) for complete claim-by-claim
                  filing audits and instant &ldquo;Thesis Broken&rdquo; email alerts.
                </p>
                <Link href="/pricing" className="btn btn-primary btn-sm">
                  <Crown size={14} /> Upgrade to Pro
                </Link>
              </div>
            )}
          </section>

          {/* 3. What Changed Since Pitch Open Diff */}
          {leadPitch && (
            <section className="dossier-card">
              <h2>What Changed Since Pitch Open ({leadPitch.entryTradeDate ?? 'Pending'})</h2>
              <div className="table-card">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Metric</th>
                      <th className="num">At Pitch Open (T+1)</th>
                      <th className="num">Latest Verified</th>
                      <th className="num">Delta / Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Share Price ({company.currency})</td>
                      <td className="num mono">
                        {formatCurrency(leadPitch.priceAtPitch, company.currency)}
                      </td>
                      <td className="num mono">
                        {formatCurrency(company.currentPrice, company.currency)}
                      </td>
                      <td
                        className="num mono"
                        style={{
                          fontWeight: 700,
                          color:
                            leadPitch.returnSincePitchPct >= 0
                              ? 'var(--accent-emerald)'
                              : 'var(--accent-crimson)',
                        }}
                      >
                        {formatSignedPct(leadPitch.returnSincePitchPct)} ({leadPitch.stance.toUpperCase()})
                      </td>
                    </tr>
                    <tr>
                      <td>Benchmark ({leadPitch.benchmarkTicker})</td>
                      <td className="num mono">${leadPitch.sp500AtPitch.toFixed(2)}</td>
                      <td className="num mono">Daily Close</td>
                      <td className="num mono">
                        {formatSignedPct(leadPitch.sp500ReturnPct)} (Alpha{' '}
                        <strong>{formatSignedPct(leadPitch.alphaPct)}</strong>)
                      </td>
                    </tr>
                    <tr>
                      <td>SEC XBRL Revenue Growth (YoY)</td>
                      <td className="num mono">Per Filing</td>
                      <td className="num mono">
                        {company.revenueGrowthYoyPct !== null
                          ? formatSignedPct(company.revenueGrowthYoyPct)
                          : 'N/A (BDC/Financial)'}
                      </td>
                      <td className="num mono">Official SEC XBRL</td>
                    </tr>
                    <tr>
                      <td>SEC XBRL Operating Margin</td>
                      <td className="num mono">Per Filing</td>
                      <td className="num mono">
                        {company.operatingMarginPct !== null
                          ? `${company.operatingMarginPct.toFixed(1)}%`
                          : 'N/A'}
                      </td>
                      <td className="num mono">Official SEC XBRL</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 4. Verified Attributed Stock Pitches with Verbatim Quotes */}
          <section className="dossier-card">
            <h2>Verified Attributed Stock Pitches ({pitches.length})</h2>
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
                      {pitch.isPaywalledSource && (
                        <span className="pill pill-amber">Paywalled Publisher (Excerpt Only)</span>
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
                      · Published {formatDateShort(pitch.publishedAt)}
                      {pitch.entryTradeDate ? ` · Measured from ${pitch.entryTradeDate} open` : ''}
                    </div>
                  </div>
                  <a
                    href={pitch.canonicalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    Verified Source <ExternalLink size={13} />
                  </a>
                </div>

                {pitch.supportingQuote && (
                  <blockquote
                    style={{
                      margin: '10px 0',
                      padding: '10px 14px',
                      borderLeft: '3px solid var(--accent-emerald)',
                      background: 'var(--bg-elevated)',
                      fontSize: 13.5,
                      color: 'var(--text-primary)',
                      display: 'flex',
                      gap: 8,
                    }}
                  >
                    <Quote size={15} color="var(--accent-emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>&ldquo;{pitch.supportingQuote}&rdquo;</span>
                  </blockquote>
                )}

                <div className="pitch-metrics-bar mono">
                  <span>
                    T+1 Open: <strong>{formatCurrency(pitch.priceAtPitch, company.currency)}</strong>
                  </span>
                  <span>
                    Return:{' '}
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
                    {pitch.benchmarkTicker}: <strong>{formatSignedPct(pitch.sp500ReturnPct)}</strong>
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

        {/* Right Column: Official SEC EDGAR Filings & Risks */}
        <aside>
          <div className="panel-light" style={{ marginBottom: 18 }}>
            <h3 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <FileText size={16} color="var(--accent-emerald)" />
              Official SEC EDGAR Filings
            </h3>
            <p className="panel-sub">
              Direct links to public SEC submissions (CIK {company.cik ?? 'N/A'}).
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {company.secHighlights.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  No recent 10-K/10-Q/8-K filings cached yet.
                </div>
              ) : (
                company.secHighlights.map((hl, idx) => (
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
                ))
              )}
            </div>
          </div>

          <div className="panel-light" style={{ marginBottom: 18 }}>
            <h3 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <ShieldAlert size={16} color="var(--accent-crimson)" />
              Key Thesis Risks
            </h3>
            <ul className="debate-list" style={{ marginTop: 8 }}>
              {company.aiRisks.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>

          <div className="panel-light">
            <h3 className="panel-title">Spotted an Error?</h3>
            <p className="panel-sub">
              Wrong entry date, split adjustment, or attribution? Help keep the record clean.
            </p>
            <Link href="/corrections" className="btn btn-secondary btn-sm" style={{ width: '100%' }}>
              View Corrections Log &amp; Report Issue
            </Link>
          </div>
        </aside>
      </div>
    </>
  );
}
