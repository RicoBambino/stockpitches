import type { Metadata } from 'next';
import { getEngineRuns } from '@/lib/repository';
import { PUBLIC_RESEARCH_FEEDS } from '@/engine/sources';
import { EngineConsole } from '@/components/EngineConsole';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Autonomous Stock Research Engine & Scoring Methodology',
  description:
    'See how StockPitches.com runs autonomously 24/7: RSS & fund letter ingestion, SEC EDGAR filing checks, live S&P 500 alpha benchmarking, and our 4-pillar Conviction Score formula.',
  alternates: { canonical: `${SITE_URL}/engine` },
};

export default function EnginePage() {
  const runs = getEngineRuns();

  return (
    <div className="container page-shell">
      <div style={{ marginBottom: 26 }}>
        <div className="hero-eyebrow">Self-Running Research Infrastructure</div>
        <h1 className="dossier-title" style={{ marginTop: 4 }}>
          Autonomous Engine &amp; Scoring Methodology
        </h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 740, margin: '8px 0 0' }}>
          StockPitches.com is engineered to operate with zero manual curation. Every 6 hours via
          Vercel Cron and GitHub Actions, the pipeline discovers new public stock pitches, verifies
          issuer fundamentals via SEC EDGAR, refreshes market returns, and recomputes every score.
        </p>
      </div>

      {/* 4-Stage Pipeline Architecture */}
      <div className="featured-grid" style={{ marginBottom: 28 }}>
        {[
          {
            step: '01 · INGEST',
            title: 'Multi-Source Discovery',
            desc: 'Polls curated value/compounder RSS & Substack feeds plus SEC EDGAR 13D/10-Q/10-K filings, matching tickers and deduplicating canonical URLs.',
          },
          {
            step: '02 · BENCHMARK',
            title: 'Live Alpha Tracking',
            desc: 'Fetches current market quotes and computes exact Return-Since-Pitch and excess Alpha vs. the S&P 500 for every thesis and author.',
          },
          {
            step: '03 · SYNTHESIZE',
            title: 'Bull vs. Bear Dossiers',
            desc: 'Fuses independent fund pitches into structured bull cases, bear counter-arguments, catalysts, and risk matrices (LLM + deterministic fallback).',
          },
          {
            step: '04 · RANK',
            title: '4-Pillar Conviction Score',
            desc: 'Weighted 0–100 composite: 30% Pitch Consensus, 25% Author Alpha, 25% Fundamental Quality (ROIC, margins, leverage), 20% Valuation Asymmetry.',
          },
        ].map((item) => (
          <div key={item.step} className="panel-light">
            <div className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent-emerald)', marginBottom: 6 }}>
              {item.step}
            </div>
            <h2 style={{ fontSize: 16, margin: '0 0 8px' }}>{item.title}</h2>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.55 }}>
              {item.desc}
            </p>
          </div>
        ))}
      </div>

      <EngineConsole initialRuns={runs} />

      <section className="dossier-card" style={{ marginTop: 24 }}>
        <h2>Active Public Feed Registry ({PUBLIC_RESEARCH_FEEDS.length} RSS Feeds + SEC EDGAR + Yahoo Finance)</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
          {PUBLIC_RESEARCH_FEEDS.map((feed) => (
            <div key={feed.id} className="pillar-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <strong>{feed.name}</strong>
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
