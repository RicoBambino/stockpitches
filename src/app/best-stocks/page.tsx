import type { Metadata } from 'next';
import { getAllCompanies, getPlatformStats } from '@/lib/repository';
import { BestStocksLeaderboard } from '@/components/BestStocksLeaderboard';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Best Stocks to Research Right Now — Autonomous Conviction Leaderboard',
  description:
    'Live quantitative & fundamental stock rankings powered by multi-source fund manager pitch consensus, verified author alpha vs. the S&P 500, SEC quality metrics, and valuation asymmetry.',
  alternates: { canonical: `${SITE_URL}/best-stocks` },
};

export default function BestStocksPage() {
  const companies = getAllCompanies({ sort: 'conviction' });
  const stats = getPlatformStats();

  return (
    <div className="container page-shell">
      <div style={{ marginBottom: 24 }}>
        <div className="hero-eyebrow">Autonomous Conviction Rankings</div>
        <h1 className="dossier-title" style={{ marginTop: 4 }}>
          Best Stocks Ranked by Research &amp; Alpha
        </h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 740, margin: '8px 0 0' }}>
          Updated automatically every 6 hours. Every company is scored 0–100 across four transparent
          pillars: <strong>Pitch Consensus (30%)</strong>, <strong>Author Alpha (25%)</strong>,{' '}
          <strong>Fundamental Quality (25%)</strong>, and{' '}
          <strong>Valuation Asymmetry (20%)</strong>. Top 5 ideas are free; unlock the full
          leaderboard with Pro.
        </p>
      </div>

      <div className="kpi-strip" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 24 }}>
        <div className="kpi-card">
          <div className="kpi-label">Strong Conviction (≥80)</div>
          <div className="kpi-value mono">{stats.strongConvictionCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Avg Excess Alpha</div>
          <div className="kpi-value mono" style={{ color: 'var(--accent-emerald)' }}>
            +{stats.avgAlpha}%
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Pitches Analyzed</div>
          <div className="kpi-value mono">{stats.totalPitches}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Engine Cadence</div>
          <div className="kpi-value mono">Every 6h</div>
        </div>
      </div>

      <BestStocksLeaderboard companies={companies} />
    </div>
  );
}
