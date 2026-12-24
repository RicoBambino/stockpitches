'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Crown, Download, Lock } from 'lucide-react';
import type { Company } from '@/lib/types';
import {
  formatCurrency,
  formatMarketCap,
  formatSignedPct,
} from '@/lib/format';
import { usePro } from '@/context/ProContext';
import { Sparkline } from '@/components/Sparkline';

const PRESETS = [
  { id: 'all', label: 'All Ranked Stocks' },
  { id: 'compounders', label: 'High-Conviction Compounders' },
  { id: 'deep-value', label: 'Deep Value (<15x EV/EBITDA)' },
  { id: 'serial-acquirers', label: 'Serial Acquirers' },
  { id: 'global-fintech', label: 'Global Fintech Rails' },
  { id: 'short-ideas', label: 'Debated / Short Signals' },
];

export function BestStocksLeaderboard({ companies }: { companies: Company[] }) {
  const { isPro, setTier } = usePro();
  const [preset, setPreset] = useState('all');

  const filtered = useMemo(() => {
    if (preset === 'all') return companies;
    if (preset === 'deep-value') {
      return companies.filter(
        (c) => c.themes.includes('deep-value') || (c.evEbitda !== null && c.evEbitda <= 16)
      );
    }
    return companies.filter((c) => c.themes.includes(preset));
  }, [companies, preset]);

  const freeRows = filtered.slice(0, 5);
  const gatedRows = filtered.slice(5);

  function exportCsv() {
    if (!isPro) return;
    const headers = [
      'Rank',
      'Ticker',
      'Company',
      'Country',
      'Sector',
      'ConvictionScore',
      'Consensus',
      'AuthorAlpha',
      'Quality',
      'Valuation',
      'Verdict',
      'AvgAlphaPct',
      'Pitches',
      'EV_EBITDA',
      'ROIC_Pct',
    ];
    const rows = filtered.map((c, idx) => [
      idx + 1,
      c.ticker,
      `"${c.name}"`,
      c.country,
      c.sector,
      c.convictionScore,
      c.consensusScore,
      c.authorAlphaScore,
      c.qualityScore,
      c.valuationScore,
      `"${c.verdict}"`,
      c.avgAlphaPct,
      c.pitchCount,
      c.evEbitda ?? '',
      c.roicPct ?? '',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stockpitches-best-stocks-${preset}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div className="theme-tabs" style={{ marginBottom: 0, paddingBottom: 0 }}>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`theme-tab ${preset === p.id ? 'theme-tab-active' : ''}`}
              onClick={() => setPreset(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={isPro ? exportCsv : () => setTier('pro')}
        >
          <Download size={14} />
          {isPro ? 'Export CSV' : 'Export CSV (Pro)'}
        </button>
      </div>

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Company</th>
              <th>Verdict</th>
              <th className="num">Conviction</th>
              <th className="num">Consensus / Alpha / Qual / Val</th>
              <th className="num">Avg Pitch α</th>
              <th className="num">EV/EBITDA</th>
              <th className="num">ROIC</th>
              <th className="num">Trend</th>
            </tr>
          </thead>
          <tbody>
            {freeRows.map((co, idx) => (
              <tr key={co.id}>
                <td className="mono" style={{ fontWeight: 700, color: 'var(--text-muted)' }}>
                  {idx + 1}
                </td>
                <td>
                  <Link
                    href={`/stocks/${co.slug}`}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}
                  >
                    <span className="ticker-badge">{co.ticker}</span>
                    <span>{co.name}</span>
                  </Link>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {co.country} · {co.sector} · {formatMarketCap(co.marketCapUsdM)} ·{' '}
                    <span className="mono">{formatCurrency(co.currentPrice, co.currency)}</span>
                  </div>
                </td>
                <td>
                  <span
                    className={`pill ${
                      co.verdict === 'Strong Conviction' || co.verdict === 'High Conviction'
                        ? 'pill-emerald'
                        : co.verdict === 'Short Signal'
                          ? 'pill-crimson'
                          : 'pill-amber'
                    }`}
                  >
                    {co.verdict}
                  </span>
                </td>
                <td className="num">
                  <span
                    className={`score-pill ${
                      co.convictionScore >= 85
                        ? 'score-high'
                        : co.convictionScore >= 68
                          ? 'score-mid'
                          : 'score-low'
                    }`}
                  >
                    {co.convictionScore.toFixed(1)}
                  </span>
                </td>
                <td className="num mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {co.consensusScore} · {co.authorAlphaScore} · {co.qualityScore} ·{' '}
                  {co.valuationScore}
                </td>
                <td
                  className="num mono"
                  style={{
                    fontWeight: 700,
                    color:
                      co.avgAlphaPct >= 0 ? 'var(--accent-emerald)' : 'var(--accent-crimson)',
                  }}
                >
                  {formatSignedPct(co.avgAlphaPct)}
                </td>
                <td className="num mono">{co.evEbitda ? `${co.evEbitda.toFixed(1)}x` : '—'}</td>
                <td className="num mono">{co.roicPct ? `${co.roicPct.toFixed(1)}%` : '—'}</td>
                <td className="num">
                  <div style={{ display: 'inline-block' }}>
                    <Sparkline data={co.sparkline} positive={co.avgAlphaPct >= 0} width={72} height={22} />
                  </div>
                </td>
              </tr>
            ))}

            {isPro &&
              gatedRows.map((co, idx) => (
                <tr key={co.id}>
                  <td className="mono" style={{ fontWeight: 700, color: 'var(--text-muted)' }}>
                    {idx + 6}
                  </td>
                  <td>
                    <Link
                      href={`/stocks/${co.slug}`}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}
                    >
                      <span className="ticker-badge">{co.ticker}</span>
                      <span>{co.name}</span>
                    </Link>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      {co.country} · {co.sector} · {formatMarketCap(co.marketCapUsdM)} ·{' '}
                      <span className="mono">{formatCurrency(co.currentPrice, co.currency)}</span>
                    </div>
                  </td>
                  <td>
                    <span
                      className={`pill ${
                        co.verdict === 'Strong Conviction' || co.verdict === 'High Conviction'
                          ? 'pill-emerald'
                          : co.verdict === 'Short Signal'
                            ? 'pill-crimson'
                            : 'pill-amber'
                      }`}
                    >
                      {co.verdict}
                    </span>
                  </td>
                  <td className="num">
                    <span
                      className={`score-pill ${
                        co.convictionScore >= 85
                          ? 'score-high'
                          : co.convictionScore >= 68
                            ? 'score-mid'
                            : 'score-low'
                      }`}
                    >
                      {co.convictionScore.toFixed(1)}
                    </span>
                  </td>
                  <td className="num mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {co.consensusScore} · {co.authorAlphaScore} · {co.qualityScore} ·{' '}
                    {co.valuationScore}
                  </td>
                  <td
                    className="num mono"
                    style={{
                      fontWeight: 700,
                      color:
                        co.avgAlphaPct >= 0 ? 'var(--accent-emerald)' : 'var(--accent-crimson)',
                    }}
                  >
                    {formatSignedPct(co.avgAlphaPct)}
                  </td>
                  <td className="num mono">{co.evEbitda ? `${co.evEbitda.toFixed(1)}x` : '—'}</td>
                  <td className="num mono">{co.roicPct ? `${co.roicPct.toFixed(1)}%` : '—'}</td>
                  <td className="num">
                    <div style={{ display: 'inline-block' }}>
                      <Sparkline
                        data={co.sparkline}
                        positive={co.avgAlphaPct >= 0}
                        width={72}
                        height={22}
                      />
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {!isPro && gatedRows.length > 0 && (
        <div className="pro-gate-card" style={{ marginTop: 24 }}>
          <Lock size={22} color="var(--accent-emerald)" style={{ marginBottom: 8 }} />
          <h3 style={{ margin: '0 0 8px' }}>
            Unlock all {gatedRows.length} remaining ranked stocks + CSV exports
          </h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, margin: '0 0 18px' }}>
            StockPitches Pro ($29/mo or $249/yr) unlocks the full autonomous conviction
            leaderboard, unlimited AI research dossiers, custom watchlist alerts, and CSV export.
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
              Try Pro Preview Now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
