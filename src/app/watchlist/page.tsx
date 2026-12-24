import type { Metadata } from 'next';
import { getAllCompanies } from '@/lib/repository';
import { WatchlistView } from '@/components/WatchlistView';

export const metadata: Metadata = {
  title: 'Watchlist & Conviction Alerts',
  description:
    'Track your favorite pitched stocks against the S&P 500, save research notes, and set conviction score alerts.',
};

export default function WatchlistPage() {
  const companies = getAllCompanies({ sort: 'conviction' });
  return (
    <div className="container page-shell">
      <div style={{ marginBottom: 24 }}>
        <div className="hero-eyebrow">Personal Research Desk</div>
        <h1 className="dossier-title" style={{ marginTop: 4 }}>
          Watchlist &amp; Pitch Alerts
        </h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 680, margin: '8px 0 0' }}>
          Benchmark your saved stock pitches against the S&amp;P 500 and set score thresholds so
          the autonomous engine notifies you the moment a new fund write-up lands.
        </p>
      </div>
      <WatchlistView companies={companies} />
    </div>
  );
}
