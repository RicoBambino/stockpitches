import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  getAlignedCompanyBenchmarkSeries,
  getAllCompanies,
  getClaimsForCompany,
  getCompanyBySlugOrTicker,
  getPitchesForCompany,
} from '@/lib/repository';
import { getServerEntitlement } from '@/lib/auth';
import {
  formatCurrency,
  formatMarketCap,
  formatSignedPct,
  SITE_NAME,
  SITE_URL,
} from '@/lib/format';
import { StockDossierClient } from '@/components/StockDossierClient';
import type { Company, Pitch, ThesisClaim } from '@/lib/types';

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
  if (!company) return { title: 'Stock Not Found' };

  const title = `${company.name} (${company.ticker}) Stock Pitches & Living Thesis Tracker`;
  const description = `Verified public stock pitches on ${company.name} (${company.ticker}), next-day-open return vs. ${company.benchmarkTicker}, and live SEC EDGAR XBRL thesis tracking.`;

  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/stocks/${company.slug}` },
    openGraph: { title, description, url: `${SITE_URL}/stocks/${company.slug}`, type: 'article' },
  };
}

async function GatedStockDossierSection({
  company,
  pitches,
  allClaims,
  benchmarkSeries,
}: {
  company: Company;
  pitches: Pitch[];
  allClaims: ThesisClaim[];
  benchmarkSeries: { date: string; stockPct: number; benchmarkPct: number }[];
}) {
  const entitlement = await getServerEntitlement();
  // STRICT SERVER-SIDE GATING: Free users only receive Claim #1 in HTML/props; Claims #2+ are redacted server-side!
  const visibleClaims = entitlement.isPro ? allClaims : allClaims.slice(0, 1);

  return (
    <StockDossierClient
      company={company}
      pitches={pitches}
      claims={visibleClaims}
      totalClaimsCount={allClaims.length}
      isProServer={entitlement.isPro}
      benchmarkSeries={benchmarkSeries}
    />
  );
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
  const allClaims = getClaimsForCompany(company.id);
  const benchmarkSeries = getAlignedCompanyBenchmarkSeries(company);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: `${company.name} (${company.ticker}) Stock Pitches & Living Thesis Tracker`,
    description: company.description,
    dateModified: company.updatedAt,
    publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
    mainEntityOfPage: `${SITE_URL}/stocks/${company.slug}`,
  };

  return (
    <div className="container page-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Database</Link>
        <span>/</span>
        <Link href={`/sectors/${company.sectorSlug}`}>{company.sector}</Link>
        <span>/</span>
        <strong style={{ color: 'var(--text-primary)' }}>{company.ticker}</strong>
      </nav>

      <header className="dossier-header-card">
        <div className="dossier-header-top">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="ticker-badge">{company.ticker}</span>
              <span className="pill pill-outline">
                {company.exchange} · {company.country}
              </span>
              <span className="pill pill-outline">{company.sector}</span>
              <span className="pill pill-neutral mono">Benchmark: {company.benchmarkTicker}</span>
            </div>
            <h1 className="dossier-title">{company.name}</h1>
            <p style={{ margin: 0, color: 'var(--text-secondary)', maxWidth: 680 }}>
              {company.description}
            </p>
          </div>

          <div className="dossier-price-block">
            <div style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Last Close ({company.currency})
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
              {formatSignedPct(company.priceChange1dPct, 2)} (1D Close-to-Close)
            </div>
          </div>
        </div>

        <div className="dossier-metrics-grid" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
          <div className="stat-cell">
            <div className="stat-cell-label">Est. Market Cap</div>
            <div className="stat-cell-val mono">{formatMarketCap(company.marketCapUsdM)}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">SEC Revenue (TTM)</div>
            <div className="stat-cell-val mono">
              {company.ttmRevenueUsdM ? `$${company.ttmRevenueUsdM.toLocaleString()}M` : 'See Filing'}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">SEC Rev Growth YoY</div>
            <div className="stat-cell-val mono">
              {company.revenueGrowthYoyPct !== null
                ? formatSignedPct(company.revenueGrowthYoyPct)
                : '—'}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">SEC Op Margin</div>
            <div className="stat-cell-val mono">
              {company.operatingMarginPct !== null
                ? `${company.operatingMarginPct.toFixed(1)}%`
                : '—'}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">Avg Pitch Alpha</div>
            <div
              className="stat-cell-val mono"
              style={{
                color:
                  company.avgAlphaPct >= 0 ? 'var(--accent-emerald)' : 'var(--accent-crimson)',
              }}
            >
              {formatSignedPct(company.avgAlphaPct)}
            </div>
          </div>
        </div>
      </header>

      <Suspense
        fallback={
          <div className="panel-light" style={{ padding: 28, color: 'var(--text-muted)' }}>
            Loading Living Thesis claims &amp; daily benchmark performance…
          </div>
        }
      >
        <GatedStockDossierSection
          company={company}
          pitches={pitches}
          allClaims={allClaims}
          benchmarkSeries={benchmarkSeries}
        />
      </Suspense>
    </div>
  );
}
