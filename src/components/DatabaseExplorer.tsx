'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Bookmark,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type { Author, Company, Pitch } from '@/lib/types';
import {
  formatCurrency,
  formatDateShort,
  formatMarketCap,
  formatSignedPct,
  THEME_DESCRIPTIONS,
  withReferralUtm,
} from '@/lib/format';
import { usePro } from '@/context/ProContext';
import { Sparkline } from '@/components/Sparkline';
import { NewsletterBox } from '@/components/NewsletterBox';

interface DatabaseExplorerProps {
  companies: Company[];
  pitches: Pitch[];
  authors: Author[];
  countries: { name: string; slug: string; count: number }[];
  sectors: { name: string; slug: string; count: number }[];
}

function getScoreClass(score: number): string {
  if (score >= 85) return 'score-pill score-high';
  if (score >= 68) return 'score-pill score-mid';
  return 'score-pill score-low';
}

function getVerdictPill(verdict: Company['verdict']): string {
  if (verdict === 'Strong Conviction' || verdict === 'High Conviction') return 'pill pill-emerald';
  if (verdict === 'Short Signal') return 'pill pill-crimson';
  return 'pill pill-amber';
}

export function DatabaseExplorer({
  companies,
  pitches,
  authors,
  countries,
  sectors,
}: DatabaseExplorerProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isWatched, toggleWatchlist } = usePro();

  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [country, setCountry] = useState(searchParams.get('country') ?? 'all');
  const [sector, setSector] = useState(searchParams.get('sector') ?? 'all');
  const [theme, setTheme] = useState(searchParams.get('theme') ?? 'all');
  const [stance, setStance] = useState(searchParams.get('stance') ?? 'all');
  const [sort, setSort] = useState(searchParams.get('sort') ?? 'conviction');
  const [expandedId, setExpandedId] = useState<string | null>(companies[0]?.id ?? null);

  // Sync active filters to URL query params so filtered views are shareable & bookmarkable
  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (country !== 'all') params.set('country', country);
    if (sector !== 'all') params.set('sector', sector);
    if (theme !== 'all') params.set('theme', theme);
    if (stance !== 'all') params.set('stance', stance);
    if (sort !== 'conviction') params.set('sort', sort);
    const qs = params.toString();
    const target = qs ? `/?${qs}` : '/';
    router.replace(target, { scroll: false });
  }, [query, country, sector, theme, stance, sort, router]);

  const pitchesByCompany = useMemo(() => {
    const map = new Map<string, Pitch[]>();
    for (const p of pitches) {
      const list = map.get(p.companyId) ?? [];
      list.push(p);
      map.set(p.companyId, list);
    }
    return map;
  }, [pitches]);

  const filtered = useMemo(() => {
    let list = [...companies];
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.ticker.toLowerCase().includes(q) ||
          c.sector.toLowerCase().includes(q) ||
          c.industry.toLowerCase().includes(q) ||
          c.country.toLowerCase().includes(q)
      );
    }
    if (country !== 'all') {
      list = list.filter((c) => c.countrySlug === country);
    }
    if (sector !== 'all') {
      list = list.filter((c) => c.sectorSlug === sector);
    }
    if (theme !== 'all') {
      list = list.filter((c) => c.themes.includes(theme));
    }
    if (stance === 'long') {
      list = list.filter((c) => c.longCount > 0 && c.shortCount === 0);
    } else if (stance === 'short') {
      list = list.filter((c) => c.shortCount > 0);
    } else if (stance === 'debate') {
      list = list.filter((c) => c.longCount > 0 && c.shortCount > 0);
    }

    switch (sort) {
      case 'pitches':
        list.sort((a, b) => b.pitchCount - a.pitchCount || b.convictionScore - a.convictionScore);
        break;
      case 'alpha':
        list.sort((a, b) => b.avgAlphaPct - a.avgAlphaPct);
        break;
      case 'latest':
        list.sort(
          (a, b) =>
            new Date(b.latestPitchAt).getTime() - new Date(a.latestPitchAt).getTime()
        );
        break;
      case 'az':
        list.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case 'conviction':
      default:
        list.sort((a, b) => b.convictionScore - a.convictionScore);
        break;
    }

    return list;
  }, [companies, query, country, sector, theme, stance, sort]);

  const totalFilteredPitches = useMemo(
    () => filtered.reduce((sum, co) => sum + co.pitchCount, 0),
    [filtered]
  );

  const hasActiveFilters =
    Boolean(query.trim()) ||
    country !== 'all' ||
    sector !== 'all' ||
    theme !== 'all' ||
    stance !== 'all';

  function resetFilters() {
    setQuery('');
    setCountry('all');
    setSector('all');
    setTheme('all');
    setStance('all');
    setSort('conviction');
  }

  return (
    <section className="workspace-section" id="database">
      <div className="container">
        {/* Horizontal Theme Filter Pills (Uniswap Explore pattern) */}
        <div className="theme-tabs" role="tablist" aria-label="Investment themes">
          <button
            type="button"
            role="tab"
            aria-selected={theme === 'all'}
            className={`theme-tab ${theme === 'all' ? 'theme-tab-active' : ''}`}
            onClick={() => setTheme('all')}
          >
            All Research ({companies.length})
          </button>
          {Object.entries(THEME_DESCRIPTIONS).map(([slug, info]) => (
            <button
              key={slug}
              type="button"
              role="tab"
              aria-selected={theme === slug}
              className={`theme-tab ${theme === slug ? 'theme-tab-active' : ''}`}
              onClick={() => setTheme(slug)}
            >
              {info.label}
            </button>
          ))}
        </div>

        {/* Sticky Multi-Dimensional Screener Toolbar */}
        <div className="toolbar-sticky">
          <div className="toolbar-row">
            <div className="search-input-wrap">
              <Search size={16} className="search-input-icon" />
              <input
                id="database-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search ticker, company, sector, or industry (e.g. TPB, SLGN, LKQ, SYM)..."
                className="input-control input-search"
                aria-label="Search stock pitches database"
              />
            </div>

            <select
              aria-label="Filter by country"
              className="select-control"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
            >
              <option value="all">All countries ({countries.length})</option>
              {countries.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by sector"
              className="select-control"
              value={sector}
              onChange={(e) => setSector(e.target.value)}
            >
              <option value="all">All sectors ({sectors.length})</option>
              {sectors.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name} ({s.count})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by stance"
              className="select-control"
              value={stance}
              onChange={(e) => setStance(e.target.value)}
            >
              <option value="all">All stances</option>
              <option value="long">Consensus Long</option>
              <option value="debate">Bull vs. Bear Debate</option>
              <option value="short">Includes Short Pitch</option>
            </select>

            <select
              aria-label="Sort companies"
              className="select-control"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="conviction">Sort: Conviction</option>
              <option value="pitches">Sort: Most Pitches</option>
              <option value="alpha">Sort: Top Alpha</option>
              <option value="latest">Sort: Latest Pitch</option>
              <option value="az">Sort: A to Z</option>
            </select>
          </div>
        </div>

        {/* Two-Column Database + Live Reactive Sidebar */}
        <div className="workspace-grid">
          <div>
            <div className="results-meta-bar">
              <div>
                Showing <strong style={{ color: 'var(--text-primary)' }}>{filtered.length}</strong>{' '}
                {filtered.length === 1 ? 'company' : 'companies'} ·{' '}
                <strong style={{ color: 'var(--text-primary)' }}>{totalFilteredPitches}</strong>{' '}
                verified {totalFilteredPitches === 1 ? 'pitch' : 'pitches'}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="btn btn-ghost btn-sm"
                    style={{ marginLeft: 10 }}
                  >
                    <SlidersHorizontal size={12} /> Reset filters
                  </button>
                )}
              </div>
              <span className="hide-mobile">Click any row to inspect pitches &amp; AI thesis</span>
            </div>

            {filtered.length === 0 ? (
              <div className="panel-light" style={{ textAlign: 'center', padding: 48 }}>
                <h3 style={{ margin: '0 0 8px' }}>No matching stock pitches</h3>
                <p style={{ color: 'var(--text-muted)', margin: '0 0 18px' }}>
                  Try broadening your search query or resetting one of the active filters.
                </p>
                <button type="button" onClick={resetFilters} className="btn btn-primary">
                  Reset all filters
                </button>
              </div>
            ) : (
              <div className="company-list">
                {filtered.map((co) => {
                  const isOpen = expandedId === co.id;
                  const coPitches = pitchesByCompany.get(co.id) ?? [];
                  const watched = isWatched(co.ticker);

                  return (
                    <article key={co.id} className="company-card">
                      <div
                        className="company-row"
                        onClick={() => setExpandedId(isOpen ? null : co.id)}
                        role="button"
                        tabIndex={0}
                        aria-expanded={isOpen}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setExpandedId(isOpen ? null : co.id);
                          }
                        }}
                      >
                        <div className="company-identity">
                          <div className="company-title-line">
                            <Link
                              href={`/stocks/${co.slug}`}
                              className="company-name-link"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {co.name}
                            </Link>
                            <span className="ticker-badge">{co.ticker}</span>
                            <span className={getVerdictPill(co.verdict)}>{co.verdict}</span>
                          </div>
                          <div className="company-meta-line">
                            <span>{co.exchange}</span>
                            <span>·</span>
                            <span>{co.country}</span>
                            <span>·</span>
                            <span>{co.sector}</span>
                            <span>·</span>
                            <span className="mono">{formatMarketCap(co.marketCapUsdM)}</span>
                            <span>·</span>
                            <span className="mono">
                              {formatCurrency(co.currentPrice, co.currency)}
                            </span>
                          </div>
                        </div>

                        <div className="hide-mobile" style={{ justifySelf: 'end' }}>
                          <Sparkline
                            data={co.sparkline}
                            positive={co.avgAlphaPct >= 0}
                            width={82}
                            height={24}
                          />
                        </div>

                        <div className="metric-col hide-mobile">
                          <div className="metric-col-label">Avg Alpha</div>
                          <div
                            className="metric-col-val mono"
                            style={{
                              color:
                                co.avgAlphaPct >= 0
                                  ? 'var(--accent-emerald)'
                                  : 'var(--accent-crimson)',
                            }}
                          >
                            {formatSignedPct(co.avgAlphaPct)}
                          </div>
                        </div>

                        <div className="metric-col hide-mobile">
                          <div className="metric-col-label">Pitches</div>
                          <div className="metric-col-val mono">
                            {co.pitchCount}
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 500,
                                color: 'var(--text-muted)',
                                marginLeft: 4,
                              }}
                            >
                              ({co.longCount}L/{co.shortCount}S)
                            </span>
                          </div>
                        </div>

                        <div className="metric-col">
                          <div className="metric-col-label">Conviction</div>
                          <span className={getScoreClass(co.convictionScore)}>
                            {co.convictionScore.toFixed(1)}
                          </span>
                        </div>

                        <span className="expand-chevron" aria-hidden="true">
                          {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </span>
                      </div>

                      {isOpen && (
                        <div className="company-expanded">
                          <p className="expanded-summary">
                            <strong style={{ color: 'var(--text-primary)' }}>
                              Autonomous Consensus Brief:{' '}
                            </strong>
                            {co.aiSummary}
                          </p>

                          <div className="expanded-pitches">
                            {coPitches.map((pitch) => (
                              <div key={pitch.id} className="mini-pitch-row">
                                <div style={{ minWidth: 0 }}>
                                  <div className="mini-pitch-title">{pitch.title}</div>
                                  <div className="mini-pitch-meta">
                                    <Link
                                      href={`/authors/${pitch.authorSlug}`}
                                      style={{ fontWeight: 600, color: 'var(--text-primary)' }}
                                    >
                                      {pitch.authorName} ({pitch.authorFirm})
                                    </Link>{' '}
                                    · {pitch.sourceType} · {formatDateShort(pitch.publishedAt)}
                                  </div>
                                </div>
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    flexShrink: 0,
                                  }}
                                >
                                  <span
                                    className={`pill ${
                                      pitch.stance === 'short'
                                        ? 'pill-crimson'
                                        : pitch.stance === 'watch'
                                          ? 'pill-amber'
                                          : 'pill-emerald'
                                    }`}
                                  >
                                    {pitch.stance.toUpperCase()}
                                  </span>
                                  <span
                                    className="mono"
                                    style={{
                                      fontSize: 12.5,
                                      fontWeight: 700,
                                      color:
                                        pitch.alphaPct >= 0
                                          ? 'var(--accent-emerald)'
                                          : 'var(--accent-crimson)',
                                    }}
                                  >
                                    {formatSignedPct(pitch.alphaPct)} α
                                  </span>
                                  <a
                                    href={withReferralUtm(pitch.canonicalUrl)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="btn btn-ghost btn-sm"
                                    title="Open original source"
                                  >
                                    <ExternalLink size={13} />
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="expanded-footer">
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              {co.industry.toLowerCase().includes('bdc') ? (
                                <>
                                  {co.priceToBook !== null && co.priceToBook !== undefined && (
                                    <span className="pill pill-outline mono">
                                      P/NAV {co.priceToBook.toFixed(2)}x
                                    </span>
                                  )}
                                  {co.peRatio !== null && (
                                    <span className="pill pill-outline mono">
                                      P/E {co.peRatio.toFixed(1)}x
                                    </span>
                                  )}
                                </>
                              ) : (
                                <>
                                  {co.evEbitda !== null && (
                                    <span className="pill pill-outline mono">
                                      EV/EBITDA {co.evEbitda.toFixed(1)}x
                                    </span>
                                  )}
                                  {co.peRatio !== null && (
                                    <span className="pill pill-outline mono">
                                      P/E {co.peRatio.toFixed(1)}x
                                    </span>
                                  )}
                                  {co.fcfYieldPct !== null && (
                                    <span className="pill pill-outline mono">
                                      FCF Yield {co.fcfYieldPct.toFixed(1)}%
                                    </span>
                                  )}
                                </>
                              )}
                              {(co.insiderTradeCount ?? 0) > 0 && (
                                <span className="pill pill-emerald mono">
                                  {co.insiderTradeCount} Form 4 Insider{' '}
                                  {co.insiderTradeCount === 1 ? 'Filing' : 'Filings'}
                                </span>
                              )}
                            </div>

                            <div style={{ display: 'flex', gap: 8 }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => toggleWatchlist(co.ticker)}
                              >
                                <Bookmark
                                  size={13}
                                  fill={watched ? 'currentColor' : 'none'}
                                />
                                {watched ? 'In Watchlist' : 'Watch'}
                              </button>
                              <Link
                                href={`/stocks/${co.slug}`}
                                className="btn btn-primary btn-sm"
                              >
                                Full Research Dossier <ArrowRight size={13} />
                              </Link>
                            </div>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Sidebar: Reactive Dark Conviction Panel + Top Alpha Authors + Newsletter */}
          <aside className="sidebar-stack">
            <div className="panel-dark">
              <h3 className="panel-dark-title">Highest Conviction Now</h3>
              <p className="panel-dark-sub">
                Live top {Math.min(8, filtered.length)} from current filter ({totalFilteredPitches}{' '}
                pitches)
              </p>
              <div className="bar-rank-list">
                {filtered.slice(0, 8).map((co) => (
                  <Link
                    key={co.id}
                    href={`/stocks/${co.slug}`}
                    className="bar-rank-item"
                  >
                    <div className="bar-rank-head">
                      <span className="bar-rank-name">
                        {co.name}{' '}
                        <span className="mono" style={{ color: '#94a3b8', fontSize: 11.5 }}>
                          · {co.ticker}
                        </span>
                      </span>
                      <span className="mono" style={{ color: '#34d399', fontWeight: 700 }}>
                        {co.convictionScore.toFixed(1)}
                      </span>
                    </div>
                    <div className="bar-rank-track">
                      <div
                        className="bar-rank-fill"
                        style={{ width: `${Math.min(100, co.convictionScore)}%` }}
                      />
                    </div>
                  </Link>
                ))}
              </div>
              <div style={{ marginTop: 18 }}>
                <Link
                  href="/best-stocks"
                  className="btn btn-emerald btn-sm"
                  style={{ width: '100%' }}
                >
                  Open Full Best Stocks Ranking →
                </Link>
              </div>
            </div>

            <div className="panel-light">
              <div className="section-header-row" style={{ marginBottom: 10 }}>
                <h3 className="panel-title" style={{ margin: 0 }}>
                  Top Alpha Authors
                </h3>
                <Link href="/authors" className="section-link" style={{ fontSize: 12 }}>
                  All →
                </Link>
              </div>
              <p className="panel-sub">
                Measured vs. benchmark (IWM / SPY) from T+1 open. Small samples flagged.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {authors.slice(0, 5).map((author) => (
                  <Link
                    key={author.id}
                    href={`/authors/${author.slug}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>{author.firm}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {author.name} · n={author.pitchCount} · {author.hitRatePct.toFixed(0)}% hit
                      </div>
                    </div>
                    <span
                      className={`pill mono ${
                        author.avgAlphaPct >= 0 ? 'pill-emerald' : 'pill-crimson'
                      }`}
                    >
                      {formatSignedPct(author.avgAlphaPct)} α
                    </span>
                  </Link>
                ))}
              </div>
            </div>

            <NewsletterBox />
          </aside>
        </div>
      </div>
    </section>
  );
}
