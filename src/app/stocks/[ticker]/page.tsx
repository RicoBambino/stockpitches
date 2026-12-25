import { Suspense } from 'react';
import { cookies } from 'next/headers';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  getAllCompanies,
  getBenchmarkBarsMap,
  getClaimsForCompany,
  getCompanyBySlugOrTicker,
  getDailyBars,
  getPitchesForCompany,
} from '@/lib/repository';
import { getServerEntitlement } from '@/lib/auth';
import {
  evaluateDossierAccess,
  METER_COOKIE_NAME,
  verifyMeterCookie,
} from '@/lib/meter';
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
  if (!company) return { title: 'Stock Not Found' };

  const title = `${company.name} (${company.ticker}) Stock Pitch, Living Thesis & SEC Form 4 Radar`;
  const description = `Verified public stock pitch on ${company.name} (${company.ticker}), next-day-open return vs. ${company.benchmarkTicker}, SEC XBRL valuation ratios, Form 4 insider buys/sells, and Living Thesis check.`;

  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/stocks/${company.slug}` },
    openGraph: { title, description, url: `${SITE_URL}/stocks/${company.slug}`, type: 'article' },
  };
}

async function GatedStockDossierSection({ companyId }: { companyId: string }) {
  const company = getCompanyBySlugOrTicker(companyId);
  if (!company) return null;

  const [entitlement, cookieStore] = await Promise.all([
    getServerEntitlement(),
    cookies(),
  ]);
  const unlockedSlugs = verifyMeterCookie(cookieStore.get(METER_COOKIE_NAME)?.value);
  const access = evaluateDossierAccess({
    isPro: entitlement.isPro,
    slug: company.slug,
    unlockedSlugs,
  });

  const pitches = getPitchesForCompany(company.id);
  const allClaims = getClaimsForCompany(company.id);
  const allInsiderTrades = company.insiderTrades ?? [];
  const stockBars = getDailyBars(company.ticker).slice(-275);
  const benchmarkBarsMap = getBenchmarkBarsMap();

  // STRICT SERVER-SIDE REDACTION: Never serialize locked claims or Form 4 rows to client
  const visibleClaims = access.hasFullAccess ? allClaims : allClaims.slice(0, 1);
  const visibleInsiders = access.hasFullAccess ? allInsiderTrades : [];
  const safeCompany = access.hasFullAccess
    ? company
    : { ...company, insiderTrades: undefined };

  return (
    <StockDossierClient
      company={safeCompany}
      pitches={pitches}
      claims={visibleClaims}
      totalClaimsCount={allClaims.length}
      insiderTrades={visibleInsiders}
      totalInsiderTradesCount={allInsiderTrades.length}
      accessState={access}
      stockBars={stockBars}
      benchmarkBarsMap={benchmarkBarsMap}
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

  const isBdc = company.industry.toLowerCase().includes('bdc');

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
            <div className="stat-cell-label">Market Cap</div>
            <div className="stat-cell-val mono">{formatMarketCap(company.marketCapUsdM)}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">{isBdc ? 'Price / NAV' : 'P/E (SEC XBRL)'}</div>
            <div className="stat-cell-val mono">
              {isBdc
                ? company.priceToBook !== null && company.priceToBook !== undefined
                  ? `${company.priceToBook.toFixed(2)}x`
                  : '—'
                : company.peRatio !== null
                  ? `${company.peRatio.toFixed(1)}x`
                  : company.priceToBook !== null && company.priceToBook !== undefined
                    ? `${company.priceToBook.toFixed(2)}x P/B`
                    : '—'}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">{isBdc ? 'P/E (NII)' : 'EV / EBITDA'}</div>
            <div className="stat-cell-val mono">
              {isBdc
                ? company.peRatio !== null
                  ? `${company.peRatio.toFixed(1)}x`
                  : company.evEbitda !== null
                    ? `${company.evEbitda.toFixed(1)}x`
                    : '—'
                : company.evEbitda !== null
                  ? `${company.evEbitda.toFixed(1)}x`
                  : '—'}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">{isBdc ? 'ROIC / Yield' : 'FCF Yield'}</div>
            <div className="stat-cell-val mono">
              {isBdc
                ? company.roicPct !== null
                  ? `${company.roicPct.toFixed(1)}%`
                  : '—'
                : company.fcfYieldPct !== null
                  ? `${company.fcfYieldPct.toFixed(1)}%`
                  : company.roicPct !== null
                    ? `${company.roicPct.toFixed(1)}% ROIC`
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
            Loading Decision Dossier, SEC XBRL claims &amp; Form 4 insider radar…
          </div>
        }
      >
        <GatedStockDossierSection companyId={company.slug} />
      </Suspense>
    </div>
  );
}
