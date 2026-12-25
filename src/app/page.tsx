import React, { Suspense } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, FileCheck2 } from 'lucide-react';
import {
  getAllAuthors,
  getAllCompanies,
  getAllPitches,
  getPlatformStats,
  getTaxonomyFacets,
} from '@/lib/repository';
import { formatCurrency, formatSignedPct } from '@/lib/format';
import { Sparkline } from '@/components/Sparkline';
import { DatabaseExplorer } from '@/components/DatabaseExplorer';

export default function HomePage() {
  const companies = getAllCompanies({ sort: 'conviction' });
  const pitches = getAllPitches();
  const authors = getAllAuthors();
  const facets = getTaxonomyFacets();
  const stats = getPlatformStats();
  const top4 = companies.slice(0, 4);

  return (
    <>
      <section className="hero-section">
        <div className="container hero-grid">
          <div>
            <div className="hero-eyebrow">US &amp; Canadian Small/Mid-Cap Living Theses</div>
            <h1 className="hero-title">
              Is this stock pitch&apos;s thesis still true today?
            </h1>
            <p className="hero-subtitle">
              StockPitches.com turns verified public stock pitches into testable claims—measured
              strictly from the next trading day&apos;s open against IWM/SPY and audited against
              official SEC EDGAR XBRL filings so you know which theses hold up and which broke.
            </p>
            <div className="hero-cta-row">
              <Link href="/best-stocks" className="btn btn-primary">
                <CheckCircle2 size={15} />
                Explore Living Theses
              </Link>
              <Link href="/methodology" className="btn btn-secondary">
                <FileCheck2 size={15} />
                Audit Our Methodology
              </Link>
            </div>
          </div>

          <div className="kpi-strip">
            <div className="kpi-card">
              <div className="kpi-label">Verified Pitches</div>
              <div className="kpi-value mono">{stats.totalPitches}</div>
              <div className="kpi-sub">100% live HTTP-200 verified sources</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Tracked Claims</div>
              <div className="kpi-value mono">{stats.totalClaims}</div>
              <div className="kpi-sub">Audited via official SEC EDGAR XBRL</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Claims On Track</div>
              <div className="kpi-value mono" style={{ color: 'var(--accent-emerald)' }}>
                {stats.intactClaims}
              </div>
              <div className="kpi-sub">Confirmed by latest 10-Q / 10-K</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Claims Broken</div>
              <div className="kpi-value mono" style={{ color: 'var(--accent-crimson)' }}>
                {stats.brokenClaims}
              </div>
              <div className="kpi-sub">Flagged transparently when filings miss</div>
            </div>
          </div>
        </div>
      </section>

      <section className="featured-strip-section">
        <div className="container">
          <div className="section-header-row">
            <h2 className="section-title">Featured Verified Small &amp; Mid-Cap Pitches</h2>
            <Link href="/best-stocks" className="section-link">
              Full Living Theses Tracker <ArrowRight size={14} />
            </Link>
          </div>

          <div className="featured-grid">
            {top4.map((co, index) => (
              <Link key={co.id} href={`/stocks/${co.slug}`} className="featured-card">
                <div className="featured-card-top">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <span
                        className="mono"
                        style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}
                      >
                        #{index + 1}
                      </span>
                      <span className="ticker-badge">{co.ticker}</span>
                    </div>
                    <div className="featured-card-name">{co.name}</div>
                    <div className="featured-card-meta">
                      {co.exchange} · {co.sector}
                    </div>
                  </div>
                  <span className="pill pill-outline mono">vs {co.benchmarkTicker}</span>
                </div>

                <div className="featured-card-bottom">
                  <div>
                    <div className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                      {formatCurrency(co.currentPrice, co.currency)}
                    </div>
                    <div
                      className="mono"
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color:
                          co.avgAlphaPct >= 0
                            ? 'var(--accent-emerald)'
                            : 'var(--accent-crimson)',
                      }}
                    >
                      {formatSignedPct(co.avgAlphaPct)} α · {co.pitchCount}{' '}
                      {co.pitchCount === 1 ? 'pitch' : 'pitches'}
                    </div>
                  </div>
                  <Sparkline
                    data={co.sparkline}
                    positive={co.avgAlphaPct >= 0}
                    width={78}
                    height={26}
                  />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <Suspense
        fallback={
          <div className="container" style={{ padding: '40px 24px' }}>
            Loading verified stock pitches…
          </div>
        }
      >
        <DatabaseExplorer
          companies={companies}
          pitches={pitches}
          authors={authors}
          countries={facets.countries}
          sectors={facets.sectors}
        />
      </Suspense>
    </>
  );
}
