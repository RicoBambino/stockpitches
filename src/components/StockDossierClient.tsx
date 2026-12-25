'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bookmark,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  FileText,
  Lock,
  Quote,
  ShieldAlert,
  Sparkles,
  Unlock,
  Users,
  XCircle,
} from 'lucide-react';
import type { ClaimStatus, Company, DailyBar, InsiderTrade, Pitch, ThesisClaim } from '@/lib/types';
import type { DossierAccessState } from '@/lib/meter';
import { formatCurrency, formatDateShort, formatSignedPct, withReferralUtm } from '@/lib/format';
import { usePro } from '@/context/ProContext';
import { BenchmarkChart } from '@/components/Sparkline';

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

function formatUsdCompact(val: number): string {
  if (!val) return '—';
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(0)}K`;
  return `$${val.toLocaleString()}`;
}

export function StockDossierClient({
  company,
  pitches,
  claims,
  totalClaimsCount,
  insiderTrades,
  totalInsiderTradesCount,
  accessState,
  stockBars,
  benchmarkBarsMap,
}: {
  company: Company;
  pitches: Pitch[];
  claims: ThesisClaim[];
  totalClaimsCount: number;
  insiderTrades: InsiderTrade[];
  totalInsiderTradesCount: number;
  accessState: DossierAccessState;
  stockBars: DailyBar[];
  benchmarkBarsMap: Record<string, DailyBar[]>;
}) {
  const router = useRouter();
  const { isWatched, toggleWatchlist } = usePro();
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const watched = isWatched(company.ticker);
  const leadPitch = pitches[0];
  const hiddenClaimsCount = Math.max(0, totalClaimsCount - claims.length);
  const isLocked = !accessState.hasFullAccess;
  const isBdc = company.industry.toLowerCase().includes('bdc');

  async function handleFreeMeterUnlock() {
    setUnlocking(true);
    setUnlockError(null);
    try {
      const res = await fetch('/api/meter/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: company.slug }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUnlockError(data.error || 'Could not unlock dossier right now.');
        return;
      }
      router.refresh();
    } catch {
      setUnlockError('Network error while unlocking.');
    } finally {
      setUnlocking(false);
    }
  }

  const insiderBuyTotal = insiderTrades
    .filter((t) => t.transactionType === 'buy')
    .reduce((sum, t) => sum + t.valueUsd, 0);
  const insiderSellTotal = insiderTrades
    .filter((t) => t.transactionType === 'sell')
    .reduce((sum, t) => sum + t.valueUsd, 0);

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

        {accessState.accessMode === 'showcase' && (
          <span className="pill pill-emerald">
            <Sparkles size={12} /> Open Showcase Dossier — 100% Unlocked Free
          </span>
        )}
        {accessState.accessMode === 'metered_unlocked' && (
          <span className="pill pill-emerald">
            <Unlock size={12} /> Unlocked Free ({accessState.remainingFreeReads} of{' '}
            {accessState.freeLimit} free reads left)
          </span>
        )}
        {accessState.accessMode === 'metered_available' && (
          <button
            type="button"
            className="btn btn-emerald btn-sm"
            disabled={unlocking}
            onClick={handleFreeMeterUnlock}
          >
            <Unlock size={13} />
            {unlocking
              ? 'Unlocking…'
              : `Unlock Full Dossier Free (${accessState.remainingFreeReads}/${accessState.freeLimit} left)`}
          </button>
        )}
        {accessState.accessMode === 'paywalled' && (
          <Link href="/pricing" className="pill pill-amber">
            Free reads used · Unlimited Reader Pass ($7/mo)
          </Link>
        )}
      </div>

      <div className="dossier-main-grid">
        <div>
          {/* 1. Interactive Multi-Timeframe & Multi-Benchmark Chart (Mobbin Fey + Perplexity + Monarch) */}
          <section className="dossier-card">
            <h2>
              Performance &amp; Benchmark Comparison ({company.ticker})
            </h2>
            <BenchmarkChart
              stockTicker={company.ticker}
              stockLabel={`${company.name} (${company.ticker})`}
              stockBars={stockBars}
              benchmarkBarsMap={benchmarkBarsMap}
              primaryBenchmark={company.benchmarkTicker}
              entryTradeDate={leadPitch?.entryTradeDate ?? null}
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

            {/* Server-Side Metered / Reader Pass Gate */}
            {isLocked && (hiddenClaimsCount > 0 || totalInsiderTradesCount > 0) && (
              <div className="pro-gate-card" style={{ marginTop: 16, marginBottom: 0 }}>
                <Lock size={20} color="var(--accent-emerald)" style={{ marginBottom: 6 }} />
                <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>
                  {hiddenClaimsCount > 0
                    ? `${hiddenClaimsCount} more SEC-evaluated ${
                        hiddenClaimsCount === 1 ? 'claim' : 'claims'
                      }`
                    : 'Full Decision Dossier'}
                  {totalInsiderTradesCount > 0
                    ? ` + ${totalInsiderTradesCount} SEC Form 4 insider ${
                        totalInsiderTradesCount === 1 ? 'trade' : 'trades'
                      }`
                    : ''}{' '}
                  inside full dossier
                </h3>

                {accessState.accessMode === 'metered_available' ? (
                  <>
                    <p style={{ color: 'var(--text-secondary)', fontSize: 13.5, margin: '0 0 14px' }}>
                      You have <strong>{accessState.remainingFreeReads} of {accessState.freeLimit}</strong>{' '}
                      free dossier reads left this month — unlock {company.ticker} now with zero
                      card required, or get unlimited access with Reader Pass ($7/mo).
                    </p>
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-emerald btn-sm"
                        disabled={unlocking}
                        onClick={handleFreeMeterUnlock}
                      >
                        <Unlock size={14} />
                        {unlocking ? 'Unlocking Dossier…' : `Unlock ${company.ticker} Free (1 of ${accessState.remainingFreeReads} left)`}
                      </button>
                      <Link href="/pricing" className="btn btn-secondary btn-sm">
                        <Crown size={14} /> Reader Pass — $7/mo
                      </Link>
                    </div>
                  </>
                ) : (
                  <>
                    <p style={{ color: 'var(--text-secondary)', fontSize: 13.5, margin: '0 0 14px' }}>
                      You&apos;ve used both free metered dossier reads this month. Start a Reader
                      Pass ($7/mo or $59/yr; $39/yr Founding) for unlimited SEC claim audits, Form 4
                      insider activity, and Thesis Broken alerts.
                    </p>
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                      <Link href="/pricing" className="btn btn-primary btn-sm">
                        <Crown size={14} /> Unlock Unlimited — $7/mo
                      </Link>
                      <Link href="/stocks/tpb" className="btn btn-secondary btn-sm">
                        View Free TPB Showcase
                      </Link>
                    </div>
                  </>
                )}

                {unlockError && (
                  <div style={{ fontSize: 12.5, color: 'var(--accent-crimson)', marginTop: 10 }}>
                    {unlockError}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 3. SEC Form 4 Open-Market Insider Activity */}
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
                <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Users size={18} color="var(--accent-emerald)" />
                  SEC Form 4 Open-Market Insider Activity
                </h2>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                  Verified direct open-market buys (Code P) &amp; sales (Code S) parsed from SEC
                  EDGAR Form 4 XML filings.
                </div>
              </div>
              {accessState.hasFullAccess && insiderTrades.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {insiderBuyTotal > 0 && (
                    <span className="pill pill-emerald mono">
                      Buys: {formatUsdCompact(insiderBuyTotal)}
                    </span>
                  )}
                  {insiderSellTotal > 0 && (
                    <span className="pill pill-crimson mono">
                      Sells: {formatUsdCompact(insiderSellTotal)}
                    </span>
                  )}
                </div>
              )}
            </div>

            {isLocked ? (
              <div
                style={{
                  padding: '16px 18px',
                  borderRadius: 10,
                  background: 'var(--bg-elevated)',
                  border: '1px dashed var(--border-strong)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                  <Lock size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  <strong>{totalInsiderTradesCount}</strong> verified open-market SEC Form 4 insider{' '}
                  {totalInsiderTradesCount === 1 ? 'filing' : 'filings'} parsed for {company.ticker}.
                </div>
                {accessState.accessMode === 'metered_available' ? (
                  <button
                    type="button"
                    className="btn btn-emerald btn-sm"
                    disabled={unlocking}
                    onClick={handleFreeMeterUnlock}
                  >
                    <Unlock size={13} /> Unlock Free
                  </button>
                ) : (
                  <Link href="/pricing" className="btn btn-primary btn-sm">
                    Unlock with Reader Pass ($7/mo)
                  </Link>
                )}
              </div>
            ) : insiderTrades.length === 0 ? (
              <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                No open-market Form 4 purchases or sales found in the most recent SEC filings.
              </div>
            ) : (
              <div className="table-card">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Insider &amp; Role</th>
                      <th>Type</th>
                      <th className="num">Shares</th>
                      <th className="num">Price</th>
                      <th className="num">Value</th>
                      <th className="num">Filing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {insiderTrades.map((trade) => (
                      <tr key={trade.id}>
                        <td className="mono" style={{ fontSize: 12.5 }}>
                          {trade.transactionDate}
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{trade.insiderName}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {trade.insiderRole}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`pill ${
                              trade.transactionType === 'buy' ? 'pill-emerald' : 'pill-crimson'
                            }`}
                          >
                            {trade.transactionType === 'buy' ? (
                              <ArrowUpRight size={11} />
                            ) : (
                              <ArrowDownRight size={11} />
                            )}
                            {trade.transactionType.toUpperCase()}
                          </span>
                        </td>
                        <td className="num mono">{trade.shares.toLocaleString()}</td>
                        <td className="num mono">
                          {trade.pricePerShare ? `$${trade.pricePerShare.toFixed(2)}` : '—'}
                        </td>
                        <td
                          className="num mono"
                          style={{
                            fontWeight: 700,
                            color:
                              trade.transactionType === 'buy'
                                ? 'var(--accent-emerald)'
                                : 'var(--accent-crimson)',
                          }}
                        >
                          {formatUsdCompact(trade.valueUsd)}
                        </td>
                        <td className="num">
                          <a
                            href={trade.filingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-ghost btn-sm"
                            title="Open official SEC Form 4"
                          >
                            Form 4 <ExternalLink size={12} />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 4. What Changed Since Pitch Open + SEC XBRL Valuation Snapshot */}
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
                      <th className="num">Delta / Source</th>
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
                      <td>{isBdc ? 'Price / NAV (Book Value)' : 'EV / EBITDA & P/E'}</td>
                      <td className="num mono">SEC XBRL + Live Price</td>
                      <td className="num mono">
                        {isBdc
                          ? company.priceToBook !== null && company.priceToBook !== undefined
                            ? `${company.priceToBook.toFixed(2)}x P/NAV`
                            : '—'
                          : `${company.evEbitda !== null ? `${company.evEbitda.toFixed(1)}x EV/EB` : '—'} · ${
                              company.peRatio !== null ? `${company.peRatio.toFixed(1)}x P/E` : '—'
                            }`}
                      </td>
                      <td className="num mono">Official SEC XBRL</td>
                    </tr>
                    <tr>
                      <td>Balance Sheet Leverage (Net Debt / EBITDA)</td>
                      <td className="num mono">Latest 10-Q / 10-K</td>
                      <td className="num mono">
                        {company.netDebtEbitda !== null
                          ? company.netDebtEbitda < 0
                            ? 'Net Cash'
                            : `${company.netDebtEbitda.toFixed(1)}x`
                          : '—'}
                      </td>
                      <td className="num mono">
                        {company.roicPct !== null ? `ROIC ${company.roicPct.toFixed(1)}%` : 'SEC XBRL'}
                      </td>
                    </tr>
                    {company.revenueGrowthYoyPct !== null && (
                      <tr>
                        <td>SEC XBRL Revenue Growth (YoY)</td>
                        <td className="num mono">Per Filing</td>
                        <td className="num mono">
                          {formatSignedPct(company.revenueGrowthYoyPct)}
                        </td>
                        <td className="num mono">
                          {company.operatingMarginPct !== null
                            ? `Op Mgn ${company.operatingMarginPct.toFixed(1)}%`
                            : 'Official SEC XBRL'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 5. Verified Attributed Stock Pitches with Verbatim Quotes */}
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
                    href={withReferralUtm(pitch.canonicalUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    {pitch.isPaywalledSource ? 'Read on Publisher' : 'Verified Source'}{' '}
                    <ExternalLink size={13} />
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

        {/* Right Column: Official SEC EDGAR Filings, Bull vs Bear & Corrections */}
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
              Steelmanned Bear Risks (&ldquo;How You Lose&rdquo;)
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
