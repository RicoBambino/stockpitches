import type { Metadata } from 'next';
import { getEngineRuns } from '@/lib/repository';
import { PUBLIC_RESEARCH_FEEDS } from '@/engine/sources';
import { getActiveMarketProvider } from '@/engine/market-provider';
import { EngineConsole } from '@/components/EngineConsole';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Engine Status & Source Pipeline',
  description:
    'Live operational status of StockPitches.com data pipelines: verified RSS ingestion, daily OHLCV market data, and SEC EDGAR XBRL thesis evaluation.',
  alternates: { canonical: `${SITE_URL}/engine` },
};

export default function EnginePage() {
  const runs = getEngineRuns();
  const marketProvider = getActiveMarketProvider();

  return (
    <div className="container page-shell">
      <div style={{ marginBottom: 26 }}>
        <div className="hero-eyebrow">Data Operations Transparency</div>
        <h1 className="dossier-title" style={{ marginTop: 4 }}>
          Ingestion Pipeline &amp; SEC EDGAR Evaluator
        </h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 740, margin: '8px 0 0' }}>
          Active market data adapter: <strong>{marketProvider.name}</strong>. Newly discovered RSS
          pitches enter <code>pending_review</code> and require human verification before appearing
          publicly. Cron triggers fail closed behind <code>CRON_SECRET</code>.
        </p>
      </div>

      <EngineConsole initialRuns={runs} />

      <section className="dossier-card" style={{ marginTop: 24 }}>
        <h2>Verified Public RSS Feed Registry ({PUBLIC_RESEARCH_FEEDS.length} Publishers)</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
          {PUBLIC_RESEARCH_FEEDS.map((feed) => (
            <div key={feed.id} className="pillar-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <strong>
                  {feed.authorFirm} ({feed.authorName})
                </strong>
                <span className="pill pill-outline">{feed.sourceType}</span>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{feed.rssUrl}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
