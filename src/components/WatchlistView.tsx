'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Bell, Bookmark, Trash2, Upload } from 'lucide-react';
import type { Company, Pitch } from '@/lib/types';
import { usePro } from '@/context/ProContext';
import { formatCurrency, formatSignedPct } from '@/lib/format';
import { Sparkline } from '@/components/Sparkline';

export function WatchlistView({
  companies,
  pitches,
}: {
  companies: Company[];
  pitches: Pitch[];
}) {
  const { watchlist, toggleWatchlist, importTickers, updateWatchlistNote, isPro } = usePro();
  const [pasteInput, setPasteInput] = useState('');
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const companyByTicker = new Map(companies.map((c) => [c.ticker.toUpperCase(), c]));
  const pitchesByTicker = new Map<string, Pitch[]>();
  for (const p of pitches) {
    const k = p.companyTicker.toUpperCase();
    const list = pitchesByTicker.get(k) ?? [];
    list.push(p);
    pitchesByTicker.set(k, list);
  }

  function handlePortfolioImport(e: React.FormEvent) {
    e.preventDefault();
    const tokens = pasteInput.split(/[\s,;\n\r]+/).filter(Boolean);
    const added = importTickers(tokens);
    setImportMsg(
      added > 0
        ? `Imported ${added} new ${added === 1 ? 'ticker' : 'tickers'} into Portfolio Radar.`
        : 'All pasted tickers are already in your Portfolio Radar.'
    );
    setPasteInput('');
  }

  const watchedWithData = watchlist.map((entry) => ({
    entry,
    company: companyByTicker.get(entry.ticker.toUpperCase()) ?? null,
    pitches: pitchesByTicker.get(entry.ticker.toUpperCase()) ?? [],
  }));

  return (
    <div className="dossier-main-grid">
      <div>
        {/* Portfolio Ticker / CSV Import Radar */}
        <section className="dossier-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Upload size={16} color="var(--accent-emerald)" />
            <h2 style={{ margin: 0 }}>Portfolio Import Radar</h2>
          </div>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', margin: '0 0 12px' }}>
            Paste your portfolio tickers (comma or newline separated) — no brokerage login
            required. We immediately flag verified pitches, short reports, and broken thesis
            claims on stocks you own.
          </p>
          <form onSubmit={handlePortfolioImport} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              type="text"
              className="input-control"
              style={{ flex: 1, minWidth: 220 }}
              value={pasteInput}
              onChange={(e) => setPasteInput(e.target.value)}
              placeholder="e.g. TPB, SLGN, LKQ, SNDA, SYM"
              aria-label="Paste portfolio tickers"
            />
            <button type="submit" className="btn btn-primary">
              Scan &amp; Add Tickers
            </button>
          </form>
          {importMsg && (
            <div style={{ fontSize: 12.5, color: 'var(--accent-emerald)', marginTop: 8, fontWeight: 600 }}>
              {importMsg}
            </div>
          )}
        </section>

        {/* Tracked Equities */}
        <section className="dossier-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h2 style={{ margin: 0 }}>Tracked Positions ({watchedWithData.length})</h2>
            <span className={`pill ${isPro ? 'pill-emerald' : 'pill-amber'}`}>
              <Bell size={12} />
              {isPro ? 'Instant Thesis Broken Alerts Active' : 'Email Alerts in Reader Pass ($7/mo)'}
            </span>
          </div>

          {watchedWithData.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
              <Bookmark size={22} style={{ marginBottom: 8 }} />
              <div>No tickers tracked yet. Paste your holdings above or click + Watch on the right.</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {watchedWithData.map(({ entry, company, pitches: tickerPitches }) => {
                const leadPitch = tickerPitches[0];
                return (
                  <div key={entry.ticker} className="pitch-card" style={{ marginBottom: 0 }}>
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
                        {company ? (
                          <Link
                            href={`/stocks/${company.slug}`}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 16 }}
                          >
                            <span className="ticker-badge">{company.ticker}</span>
                            {company.name}
                          </Link>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                            <span className="ticker-badge">{entry.ticker}</span>
                            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                              No verified pitch published yet (watching for future pitches)
                            </span>
                          </span>
                        )}
                        {leadPitch && (
                          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                            Latest: <strong>{leadPitch.stance.toUpperCase()}</strong> by{' '}
                            {leadPitch.authorFirm} · Thesis:{' '}
                            <strong>{leadPitch.thesisHealth.replace('_', ' ')}</strong>
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {company && (
                          <>
                            <span className="mono" style={{ fontWeight: 700 }}>
                              {formatCurrency(company.currentPrice, company.currency)}
                            </span>
                            <Sparkline
                              data={company.sparkline}
                              positive={company.avgAlphaPct >= 0}
                              width={66}
                              height={20}
                            />
                            <span
                              className="mono"
                              style={{
                                fontWeight: 700,
                                fontSize: 12.5,
                                color:
                                  company.avgAlphaPct >= 0
                                    ? 'var(--accent-emerald)'
                                    : 'var(--accent-crimson)',
                              }}
                            >
                              {formatSignedPct(company.avgAlphaPct)} α
                            </span>
                          </>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => toggleWatchlist(entry.ticker)}
                          title="Remove"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      className="input-control"
                      style={{ height: 34, fontSize: 13, marginTop: 10 }}
                      value={entry.notes}
                      placeholder="Add personal thesis notes..."
                      onChange={(e) => updateWatchlistNote(entry.ticker, e.target.value)}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <aside>
        <div className="panel-dark">
          <h3 className="panel-dark-title">Verified Small-Cap Coverage</h3>
          <p className="panel-dark-sub">One-click add to Portfolio Radar</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {companies.map((co) => {
              const saved = watchlist.some(
                (w) => w.ticker.toUpperCase() === co.ticker.toUpperCase()
              );
              return (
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
                      {co.ticker} · ${co.currentPrice.toFixed(2)} ({formatSignedPct(co.avgAlphaPct)} α)
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm ${saved ? 'btn-secondary' : 'btn-emerald'}`}
                    onClick={() => toggleWatchlist(co.ticker)}
                  >
                    {saved ? 'Watching' : '+ Watch'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
