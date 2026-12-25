import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getAllCompanies, getAllPitches, getPlatformStats } from '@/lib/repository';
import { getServerEntitlement } from '@/lib/auth';
import { BestStocksLeaderboard } from '@/components/BestStocksLeaderboard';
import { SITE_URL } from '@/lib/format';
import type { Company, Pitch } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Living Theses Leaderboard — Which Stock Pitches Are Still True?',
  description:
    'Live SEC EDGAR XBRL thesis tracking and next-trading-day open return leaderboard for verified US & Canadian small- and mid-cap stock pitches.',
  alternates: { canonical: `${SITE_URL}/best-stocks` },
};

async function GatedBestStocksSection({
  allPitches,
  companiesById,
}: {
  allPitches: Pitch[];
  companiesById: Record<string, Company>;
}) {
  const entitlement = await getServerEntitlement();
  // STRICT SERVER-SIDE GATING: Free/anonymous visitors only receive top 3 rows in the server response
  const visiblePitches = entitlement.isPro ? allPitches : allPitches.slice(0, 3);

  return (
    <BestStocksLeaderboard
      pitches={visiblePitches}
      companiesById={companiesById}
      totalCount={allPitches.length}
      isProServer={entitlement.isPro}
    />
  );
}

export default async function BestStocksPage() {
  const companies = getAllCompanies({ sort: 'conviction' });
  const allPitches = getAllPitches();
  const stats = getPlatformStats();
  const companiesById = Object.fromEntries(companies.map((c) => [c.id, c]));

  return (
    <div className="container page-shell">
      <div style={{ marginBottom: 24 }}>
        <div className="hero-eyebrow">Living Thesis Tracker</div>
        <h1 className="dossier-title" style={{ marginTop: 4 }}>
          Which Stock Pitches Are Actually Holding Up?
        </h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 740, margin: '8px 0 0' }}>
          Every verified pitch is benchmarked from the <strong>next trading day&apos;s open</strong>{' '}
          against <strong>IWM</strong> (small caps) or <strong>SPY</strong> (mid/large caps), and
          its core thesis claims are continuously checked against official SEC EDGAR XBRL filings.
        </p>
      </div>

      <div className="kpi-strip" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 24 }}>
        <div className="kpi-card">
          <div className="kpi-label">Verified Pitches</div>
          <div className="kpi-value mono">{stats.totalPitches}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Tracked Claims</div>
          <div className="kpi-value mono">{stats.totalClaims}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Claims On Track</div>
          <div className="kpi-value mono" style={{ color: 'var(--accent-emerald)' }}>
            {stats.intactClaims}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Claims Broken</div>
          <div className="kpi-value mono" style={{ color: 'var(--accent-crimson)' }}>
            {stats.brokenClaims}
          </div>
        </div>
      </div>

      <Suspense
        fallback={
          <div className="panel-light" style={{ padding: 28, color: 'var(--text-muted)' }}>
            Loading verified Living Thesis leaderboard…
          </div>
        }
      >
        <GatedBestStocksSection allPitches={allPitches} companiesById={companiesById} />
      </Suspense>
    </div>
  );
}
