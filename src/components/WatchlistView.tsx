'use client';

import React from 'react';
import Link from 'next/link';
import { Bell, Bookmark, Trash2 } from 'lucide-react';
import type { Company } from '@/lib/types';
import { usePro } from '@/context/ProContext';
import { formatCurrency, formatSignedPct } from '@/lib/format';
import { BenchmarkChart, Sparkline } from '@/components/Sparkline';

export function WatchlistView({ companies }: { companies: Company[] }) {
  const { watchlist, toggleWatchlist, updateWatchlistNote, isPro } = usePro();

  const companyByTicker = new Map(companies.map((c) => [c.ticker.toUpperCase(), c]));
  const watchedCompanies = watchlist
    .map((entry) => ({
      entry,
      company: companyByTicker.get(entry.ticker.toUpperCase()),
    }))
    .filter((item): item is { entry: (typeof watchlist)[number]; company: Company } =>
      Boolean(item.company)
    );

  // Average sparkline across watched stocks for Fey-style "Watchlist vs S&P 500" chart
  const compositeSeries =
    watchedCompanies.length > 0
      ? watchedCompanies[0].company.sparkline.map((_, idx) => {
          const sum = watchedCompanies.reduce((acc, item) => {
            const base = item.company.sparkline[0] || 1;
            const cur = item.company.sparkline[idx] ?? base;
            return acc + (cur / base) * 100;
          }, 0);
          return Number((sum / watchedCompanies.length).toFixed(2));
        })
      : [];

  const avgWatchlistAlpha =
    watchedCompanies.length > 0
      ? watchedCompanies.reduce((sum, item) => sum + item.company.avgAlphaPct, 0) /
        watchedCompanies.length
      : 0;

  if (watchedCompanies.length === 0) {
    return (
      <div className="panel-light" style={{ textAlign: 'center', padding: 56 }}>
        <Bookmark size={26} color="var(--text-muted)" style={{ marginBottom: 10 }} />
        <h2 style={{ margin: '0 0 8px' }}>Your Watchlist is empty</h2>
        <p style={{ color: 'var(--text-secondary)', margin: '0 0 18px' }}>
          Click &ldquo;Watch&rdquo; on any stock in the database to track conviction scores, alpha
          vs. S&amp;P 500, and receive real-time alerts when new fund manager pitches drop.
        </p>
        <Link href="/" className="btn btn-primary">
          Browse Stock Pitches Database
        </Link>
      </div>
    );
  }

  return (
    <div className="dossier-main-grid">
      {/* Left: Fey-inspired Watchlist vs S&P 500 Benchmark + Alert Rules */}
      <div>
        <section className="dossier-card">
          <h2>Watchlist Composite vs. S&amp;P 500</h2>
          <BenchmarkChart
            stockSeries={compositeSeries}
            stockLabel={`Your Watchlist (${watchedCompanies.length} stocks)`}
            alphaPct={avgWatchlistAlpha}
          />
        </section>

        <section className="dossier-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h2 style={{ margin: 0 }}>Tracked Equities &amp; Conviction Alerts</h2>
            <span className={`pill ${isPro ? 'pill-emerald' : 'pill-amber'}`}>
              <Bell size={12} />
              {isPro ? 'Real-Time Email Alerts Active' : 'Instant Alerts (Pro Feature)'}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {watchedCompanies.map(({ entry, company }) => (
              <div key={company.id} className="pitch-card" style={{ marginBottom: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <Link
                      href={`/stocks/${company.slug}`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 16 }}
                    >
                      <span className="ticker-badge">{company.ticker}</span>
                      {company.name}
                    </Link>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                      {company.exchange} · {company.country} ·{' '}
                      <span className="mono">{formatCurrency(company.currentPrice, company.currency)}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <Sparkline data={company.sparkline} positive={company.avgAlphaPct >= 0} width={68} height={22} />
                    <span className="score-pill score-high">{company.convictionScore.toFixed(1)}</span>
                    <span
                      className="mono"
                      style={{
                        fontWeight: 700,
                        fontSize: 13,
                        color:
                          company.avgAlphaPct >= 0
                            ? 'var(--accent-emerald)'
                            : 'var(--accent-crimson)',
                      }}
                    >
                      {formatSignedPct(company.avgAlphaPct)} α
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => toggleWatchlist(company.ticker)}
                      title="Remove from watchlist"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 165px',
                    gap: 10,
                    marginTop: 12,
                  }}
                >
                  <input
                    type="text"
                    className="input-control"
                    style={{ height: 36, fontSize: 13 }}
                    value={entry.notes}
                    placeholder="Add thesis notes or key catalysts to watch..."
                    onChange={(e) =>
                      updateWatchlistNote(
                        company.ticker,
                        e.target.value,
                        entry.minConvictionAlert
                      )
                    }
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="input-control mono"
                    style={{ height: 36, fontSize: 13 }}
                    value={entry.minConvictionAlert ?? ''}
                    placeholder="Alert ≥ score"
                    onChange={(e) =>
                      updateWatchlistNote(
                        company.ticker,
                        entry.notes,
                        e.target.value ? Number(e.target.value) : null
                      )
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Right: Quick Add Suggestions */}
      <aside>
        <div className="panel-dark">
          <h3 className="panel-dark-title">Add High-Conviction Ideas</h3>
          <p className="panel-dark-sub">One-click add from the autonomous leaderboard</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {companies
              .filter((c) => !watchlist.some((w) => w.ticker.toUpperCase() === c.ticker.toUpperCase()))
              .slice(0, 6)
              .map((co) => (
                <div
                  key={co.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '9px 12px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.06)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{co.name}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: '#94a3b8' }}>
                      {co.ticker} · Score {co.convictionScore.toFixed(1)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-emerald btn-sm"
                    onClick={() => toggleWatchlist(co.ticker)}
                  >
                    + Watch
                  </button>
                </div>
              ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
