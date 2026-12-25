'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Crown, Download, Lock } from 'lucide-react';
import type { Company, Pitch } from '@/lib/types';
import { formatCurrency, formatDateShort, formatSignedPct } from '@/lib/format';
import { Sparkline } from '@/components/Sparkline';

const HEALTH_FILTERS = [
  { id: 'all', label: 'All Living Theses' },
  { id: 'intact', label: 'Intact' },
  { id: 'under_pressure', label: 'Watch / Under Pressure' },
  { id: 'broken', label: 'Broken' },
];

export function BestStocksLeaderboard({
  pitches,
  companiesById,
  totalCount,
  isProServer,
}: {
  pitches: Pitch[];
  companiesById: Record<string, Company>;
  totalCount: number;
  isProServer: boolean;
}) {
  const [filter, setFilter] = useState('all');

  const filtered = useMemo(() => {
    if (filter === 'all') return pitches;
    return pitches.filter((p) => p.thesisHealth === filter);
  }, [pitches, filter]);

  const hiddenCount = Math.max(0, totalCount - pitches.length);

  function exportCsv() {
    if (!isProServer) return;
    const headers = [
      'Ticker',
      'Company',
      'Stance',
      'Author',
      'PublishedDate',
      'EntryTradeDate',
      'EntryOpen',
      'ReturnPct',
      'Benchmark',
      'BenchmarkReturnPct',
      'AlphaPct',
      'ThesisHealth',
      'SourceURL',
    ];
    const rows = filtered.map((p) => [
      p.companyTicker,
      `"${p.companyName}"`,
      p.stance,
      `"${p.authorFirm}"`,
      p.publishedAt.slice(0, 10),
      p.entryTradeDate ?? '',
      p.priceAtPitch,
      p.returnSincePitchPct,
      p.benchmarkTicker,
      p.sp500ReturnPct,
      p.alphaPct,
      p.thesisHealth,
      p.canonicalUrl,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stockpitches-living-theses-${filter}.csv`;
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
          {HEALTH_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`theme-tab ${filter === f.id ? 'theme-tab-active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {isProServer ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv}>
            <Download size={14} /> Export CSV
          </button>
        ) : (
          <Link href="/pricing" className="btn btn-secondary btn-sm">
            <Lock size={13} /> Export CSV (Pro)
          </Link>
        )}
      </div>

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Company &amp; Pitch</th>
              <th>Stance</th>
              <th>Thesis Health</th>
              <th className="num">T+1 Open</th>
              <th className="num">Return</th>
              <th className="num">Alpha vs. Bench</th>
              <th className="num">30D Daily</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => {
              const co = companiesById[p.companyId];
              return (
                <tr key={p.id}>
                  <td>
                    <Link
                      href={`/stocks/${p.companyTicker.toLowerCase()}`}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}
                    >
                      <span className="ticker-badge">{p.companyTicker}</span>
                      <span>{p.companyName}</span>
                    </Link>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      {p.authorFirm} · Published {formatDateShort(p.publishedAt)}
                      {p.entryTradeDate ? ` · Entry ${p.entryTradeDate}` : ''}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`pill ${
                        p.stance === 'short' ? 'pill-crimson' : 'pill-emerald'
                      }`}
                    >
                      {p.stance.toUpperCase()}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`pill ${
                        p.thesisHealth === 'broken'
                          ? 'pill-crimson'
                          : p.thesisHealth === 'intact' || p.thesisHealth === 'played_out'
                            ? 'pill-emerald'
                            : 'pill-amber'
                      }`}
                    >
                      {p.thesisHealth.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="num mono">
                    {formatCurrency(p.priceAtPitch, co?.currency ?? 'USD')}
                  </td>
                  <td
                    className="num mono"
                    style={{
                      fontWeight: 700,
                      color:
                        p.returnSincePitchPct >= 0
                          ? 'var(--accent-emerald)'
                          : 'var(--accent-crimson)',
                    }}
                  >
                    {formatSignedPct(p.returnSincePitchPct)}
                  </td>
                  <td
                    className="num mono"
                    style={{
                      fontWeight: 700,
                      color:
                        p.alphaPct >= 0 ? 'var(--accent-emerald)' : 'var(--accent-crimson)',
                    }}
                  >
                    {formatSignedPct(p.alphaPct)} ({p.benchmarkTicker})
                  </td>
                  <td className="num">
                    {co?.sparkline?.length ? (
                      <div style={{ display: 'inline-block' }}>
                        <Sparkline
                          data={co.sparkline}
                          positive={p.returnSincePitchPct >= 0}
                          width={72}
                          height={22}
                        />
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {hiddenCount > 0 && (
        <div className="pro-gate-card" style={{ marginTop: 24 }}>
          <Lock size={22} color="var(--accent-emerald)" style={{ marginBottom: 8 }} />
          <h3 style={{ margin: '0 0 8px' }}>
            {hiddenCount} more Living Theses gated server-side for Pro subscribers
          </h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, margin: '0 0 18px' }}>
            Sign in and upgrade to StockPitches Pro ($19/mo or $179/yr; $129/yr Founding) to
            unlock every tracked thesis, SEC filing claim audit, CSV export, and &ldquo;Thesis
            Broken&rdquo; email alerts.
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link href="/pricing" className="btn btn-primary">
              <Crown size={14} /> View Pro Plans ($19/mo)
            </Link>
            <Link href="/login" className="btn btn-secondary">
              Sign In
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
