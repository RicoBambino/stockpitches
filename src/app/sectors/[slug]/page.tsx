import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAllCompanies, getTaxonomyFacets } from '@/lib/repository';
import { formatCurrency, formatMarketCap, formatSignedPct, SITE_URL } from '@/lib/format';
import { Sparkline } from '@/components/Sparkline';

export function generateStaticParams() {
  return getTaxonomyFacets().sectors.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const sector = getTaxonomyFacets().sectors.find((s) => s.slug === slug);
  if (!sector) return { title: 'Sector Not Found' };
  return {
    title: `Best ${sector.name} Stock Pitches & Investment Theses`,
    description: `Explore ${sector.count} ${sector.name} stocks with ${sector.pitches} curated fund manager pitches, Conviction Scores, and live S&P 500 alpha on StockPitches.com.`,
    alternates: { canonical: `${SITE_URL}/sectors/${sector.slug}` },
  };
}

export default async function SectorSeoPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const facets = getTaxonomyFacets();
  const sector = facets.sectors.find((s) => s.slug === slug);
  if (!sector) notFound();

  const companies = getAllCompanies({ sector: slug, sort: 'conviction' });

  return (
    <div className="container page-shell">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Database</Link>
        <span>/</span>
        <span>Sectors</span>
        <span>/</span>
        <strong style={{ color: 'var(--text-primary)' }}>{sector.name}</strong>
      </nav>

      <div style={{ marginBottom: 24 }}>
        <div className="hero-eyebrow">Sector Research Collection</div>
        <h1 className="dossier-title">{sector.name} Stock Pitches</h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 680 }}>
          {sector.count} tracked {sector.name.toLowerCase()} equities backed by {sector.pitches}{' '}
          institutional stock pitches, ranked by our autonomous 4-pillar Conviction Score.
        </p>
      </div>

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Company</th>
              <th>Market</th>
              <th>Verdict</th>
              <th className="num">Conviction</th>
              <th className="num">Avg Pitch α</th>
              <th className="num">ROIC</th>
              <th className="num">Trend</th>
            </tr>
          </thead>
          <tbody>
            {companies.map((co) => (
              <tr key={co.id}>
                <td>
                  <Link href={`/stocks/${co.slug}`} style={{ fontWeight: 700, display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span className="ticker-badge">{co.ticker}</span>
                    {co.name}
                  </Link>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {co.industry} · {formatMarketCap(co.marketCapUsdM)} ·{' '}
                    <span className="mono">{formatCurrency(co.currentPrice, co.currency)}</span>
                  </div>
                </td>
                <td>{co.country}</td>
                <td>
                  <span className="pill pill-emerald">{co.verdict}</span>
                </td>
                <td className="num">
                  <span className="score-pill score-high">{co.convictionScore.toFixed(1)}</span>
                </td>
                <td className="num mono" style={{ fontWeight: 700, color: co.avgAlphaPct >= 0 ? 'var(--accent-emerald)' : 'var(--accent-crimson)' }}>
                  {formatSignedPct(co.avgAlphaPct)}
                </td>
                <td className="num mono">{co.roicPct ? `${co.roicPct.toFixed(1)}%` : '—'}</td>
                <td className="num">
                  <div style={{ display: 'inline-block' }}>
                    <Sparkline data={co.sparkline} positive={co.avgAlphaPct >= 0} width={70} height={22} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
