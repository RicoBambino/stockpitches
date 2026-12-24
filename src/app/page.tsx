import React, { Suspense } from 'react';
import Link from 'next/link';
import { ArrowRight, Cpu, TrendingUp } from 'lucide-react';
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
      {/* Editorial Hero + 4-KPI Strip */}
      <section className="hero-section">
        <div className="container hero-grid">
          <div>
            <div className="hero-eyebrow">Autonomous Equity Research Database</div>
            <h1 className="hero-title">
              Every great stock pitch, scored by alpha &amp; fundamentals.
            </h1>
            <p className="hero-subtitle">
              StockPitches.com continuously ingests public fund manager letters, independent
              research write-ups, and SEC filings—tracking live return vs. the S&amp;P 500
              since pitch date so you can focus only on the highest-conviction ideas.
            </p>
            <div className="hero-cta-row">
              <Link href="/best-stocks" className="btn btn-primary">
                <TrendingUp size={15} />
                Explore Best Stocks Leaderboard
              </Link>
              <Link href="/engine" className="btn btn-secondary">
                <Cpu size={15} />
                How the Autonomous Engine Works
              </Link>
            </div>
          </div>

          <div className="kpi-strip">
            <div className="kpi-card">
              <div className="kpi-label">Tracked Companies</div>
              <div className="kpi-value mono">{stats.totalCompanies}</div>
              <div className="kpi-sub">Across {facets.countries.length} global markets</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Verified Pitches</div>
              <div className="kpi-value mono">{stats.totalPitches}</div>
              <div className="kpi-sub">Attributed across {stats.totalAuthors} funds &amp; writers</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Avg Pitch Alpha</div>
              <div
                className="kpi-value mono"
                style={{ color: 'var(--accent-emerald)' }}
              >
                {formatSignedPct(stats.avgAlpha)}
              </div>
              <div className="kpi-sub">Excess return vs. S&amp;P 500 since pitch</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Strong Conviction</div>
              <div className="kpi-value mono">{stats.strongConvictionCount}</div>
              <div className="kpi-sub">Scoring ≥ 80/100 across all 4 pillars</div>
            </div>
          </div>
        </div>
      </section>

      {/* Uniswap Explore-inspired Featured Top Conviction Strip */}
      <section className="featured-strip-section">
        <div className="container">
          <div className="section-header-row">
            <h2 className="section-title">Top Conviction Ideas Right Now</h2>
            <Link href="/best-stocks" className="section-link">
              Full Ranked Leaderboard <ArrowRight size={14} />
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
                      {co.country} · {co.sector}
                    </div>
                  </div>
                  <span className="score-pill score-high">{co.convictionScore.toFixed(1)}</span>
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
                      {formatSignedPct(co.avgAlphaPct)} avg α · {co.pitchCount}{' '}
                      {co.pitchCount === 1 ? 'pitch' : 'pitches'}
                    </div>
                  </div>
                  <Sparkline data={co.sparkline} positive={co.avgAlphaPct >= 0} width={78} height={26} />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Full Interactive Database Explorer */}
      <Suspense fallback={<div className="container" style={{ padding: '40px 24px' }}>Loading stock pitches database…</div>}>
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
