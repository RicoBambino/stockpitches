import type { Metadata } from 'next';
import { getAllCompanies, getAllPitches } from '@/lib/repository';
import { WatchlistView } from '@/components/WatchlistView';

export const metadata: Metadata = {
  title: 'Portfolio Import Radar & Thesis Broken Alerts',
  description:
    'Import your stock tickers to immediately flag verified small-cap pitches, short reports, and broken SEC filing thesis claims on stocks you own.',
};

export default function WatchlistPage() {
  const companies = getAllCompanies({ sort: 'conviction' });
  const pitches = getAllPitches();
  return (
    <div className="container page-shell">
      <div style={{ marginBottom: 24 }}>
        <div className="hero-eyebrow">Personal Research Desk</div>
        <h1 className="dossier-title" style={{ marginTop: 4 }}>
          Portfolio Import Radar &amp; Alerts
        </h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 680, margin: '8px 0 0' }}>
          Paste your holdings to flag active long/short pitches and receive instant alerts when
          new SEC filings break a tracked pitch&apos;s thesis.
        </p>
      </div>
      <WatchlistView companies={companies} pitches={pitches} />
    </div>
  );
}
