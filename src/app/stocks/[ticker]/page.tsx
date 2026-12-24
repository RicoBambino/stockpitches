import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  getAllCompanies,
  getCompanyBySlugOrTicker,
  getPitchesForCompany,
} from '@/lib/repository';
import {
  formatCurrency,
  formatMarketCap,
  formatSignedPct,
  SITE_NAME,
  SITE_URL,
} from '@/lib/format';
import { StockDossierClient } from '@/components/StockDossierClient';

export function generateStaticParams() {
  return getAllCompanies().map((c) => ({ ticker: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ ticker: string }>;
}): Promise<Metadata> {
  const { ticker } = await params;
  const company = getCompanyBySlugOrTicker(ticker);
  if (!company) {
    return { title: 'Stock Not Found' };
  }

  const title = `${company.name} (${company.ticker}) Stock Pitches, Thesis & Conviction Score (${company.convictionScore.toFixed(1)})`;
  const description = `Read ${company.pitchCount} curated fund manager stock pitches on ${company.name} (${company.ticker}). Conviction Score: ${company.convictionScore.toFixed(1)}/100 (${company.verdict}), avg alpha ${formatSignedPct(company.avgAlphaPct)} vs S&P 500, bull vs. bear synthesis, and SEC filing highlights.`;

  return {
    title,
    description,
    alternates: {
      canonical: `${SITE_URL}/stocks/${company.slug}`,
    },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}/stocks/${company.slug}`,
      type: 'article',
    },
  };
}

export default async function StockDetailPage({
  params,
}: {
  params: Promise<{ ticker: string }>;
}) {
  const { ticker } = await params;
  const company = getCompanyBySlugOrTicker(ticker);
  if (!company) notFound();

  const pitches = getPitchesForCompany(company.id);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: `${company.name} (${company.ticker}) Stock Pitches & Investment Thesis`,
    description: company.aiSummary,
    dateModified: company.updatedAt,
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: SITE_URL,
    },
    mainEntityOfPage: `${SITE_URL}/stocks/${company.slug}`,
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Stock Pitches Database', item: SITE_URL },
      {
        '@type': 'ListItem',
        position: 2,
        name: company.sector,
        item: `${SITE_URL}/sectors/${company.sectorSlug}`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: `${company.name} (${company.ticker})`,
        item: `${SITE_URL}/stocks/${company.slug}`,
      },
    ],
  };

  return (
    <div className="container page-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify([jsonLd, breadcrumbLd]) }}
      />

      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Database</Link>
        <span>/</span>
        <Link href={`/sectors/${company.sectorSlug}`}>{company.sector}</Link>
        <span>/</span>
        <Link href={`/countries/${company.countrySlug}`}>{company.country}</Link>
        <span>/</span>
        <strong style={{ color: 'var(--text-primary)' }}>{company.ticker}</strong>
      </nav>

      {/* Quartz + Monarch Inspired Executive Header Card */}
      <header className="dossier-header-card">
        <div className="dossier-header-top">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="ticker-badge">{company.ticker}</span>
              <span className="pill pill-outline">
                {company.exchange} · {company.country}
              </span>
              <span className="pill pill-outline">{company.sector}</span>
              <span
                className={`pill ${
                  company.verdict === 'Strong Conviction' || company.verdict === 'High Conviction'
                    ? 'pill-emerald'
                    : company.verdict === 'Short Signal'
                      ? 'pill-crimson'
                      : 'pill-amber'
                }`}
              >
                {company.verdict}
              </span>
            </div>
            <h1 className="dossier-title">{company.name}</h1>
            <p style={{ margin: 0, color: 'var(--text-secondary)', maxWidth: 680 }}>
              {company.description}
            </p>
          </div>

          <div className="dossier-price-block">
            <div style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Last Price ({company.currency})
            </div>
            <div className="dossier-price mono">
              {formatCurrency(company.currentPrice, company.currency)}
            </div>
            <div
              className="mono"
              style={{
                fontSize: 13.5,
                fontWeight: 700,
                color:
                  company.priceChange1dPct >= 0
                    ? 'var(--accent-emerald)'
                    : 'var(--accent-crimson)',
              }}
            >
              {formatSignedPct(company.priceChange1dPct, 2)} (1D) · Upside Target{' '}
              {formatSignedPct(company.upsideTargetPct)}
            </div>
          </div>
        </div>

        {/* 6-Cell Fundamental Snapshot Grid */}
        <div className="dossier-metrics-grid">
          <div className="stat-cell">
            <div className="stat-cell-label">Market Cap</div>
            <div className="stat-cell-val mono">{formatMarketCap(company.marketCapUsdM)}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">P/E Ratio</div>
            <div className="stat-cell-val mono">
              {company.peRatio ? `${company.peRatio.toFixed(1)}x` : 'N/M'}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">EV / EBITDA</div>
            <div className="stat-cell-val mono">
              {company.evEbitda ? `${company.evEbitda.toFixed(1)}x` : 'N/M'}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">ROIC</div>
            <div className="stat-cell-val mono">
              {company.roicPct ? `${company.roicPct.toFixed(1)}%` : '—'}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">Operating Margin</div>
            <div className="stat-cell-val mono">
              {company.operatingMarginPct ? `${company.operatingMarginPct.toFixed(1)}%` : '—'}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">FCF Yield</div>
            <div className="stat-cell-val mono">
              {company.fcfYieldPct ? `${company.fcfYieldPct.toFixed(1)}%` : '—'}
            </div>
          </div>
        </div>
      </header>

      <StockDossierClient company={company} pitches={pitches} />
    </div>
  );
}
