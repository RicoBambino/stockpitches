import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAllCompanies, getTaxonomyFacets } from '@/lib/repository';
import { formatCurrency, formatMarketCap, formatSignedPct, SITE_URL } from '@/lib/format';
import { Sparkline } from '@/components/Sparkline';

export function generateStaticParams() {
  return getTaxonomyFacets().countries.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const country = getTaxonomyFacets().countries.find((c) => c.slug === slug);
  if (!country) return { title: 'Country Not Found' };
  return {
    title: `Best ${country.name} Stock Pitches & Fund Manager Write-Ups`,
    description: `Browse ${country.count} publicly traded ${country.name} stocks with ${country.pitches} curated investment theses, Conviction Scores, and verified alpha on StockPitches.com.`,
    alternates: { canonical: `${SITE_URL}/countries/${country.slug}` },
  };
}

export default async function CountrySeoPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const country = getTaxonomyFacets().countries.find((c) => c.slug === slug);
  if (!country) notFound();

  const companies = getAllCompanies({ country: slug, sort: 'conviction' });

  return (
    <div className="container page-shell">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Database</Link>
        <span>/</span>
        <span>Markets</span>
        <span>/</span>
        <strong style={{ color: 'var(--text-primary)' }}>{country.name}</strong>
      </nav>

      <div style={{ marginBottom: 24 }}>
        <div className="hero-eyebrow">Regional Equity Research</div>
        <h1 className="dossier-title">{country.name} Stock Pitches</h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 680 }}>
          {country.count} listed equities in {country.name} covered by {country.pitches}{' '}
          attributed fund letters and research write-ups, ranked by live Conviction Score.
        </p>
      </div>

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Company</th>
              <th>Sector</th>
              <th>Verdict</th>
              <th className="num">Conviction</th>
              <th className="num">Avg Pitch α</th>
              <th className="num">EV/EBITDA</th>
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
                    {co.exchange} · {formatMarketCap(co.marketCapUsdM)} ·{' '}
                    <span className="mono">{formatCurrency(co.currentPrice, co.currency)}</span>
                  </div>
                </td>
                <td>{co.sector}</td>
                <td>
                  <span className="pill pill-emerald">{co.verdict}</span>
                </td>
                <td className="num">
                  <span className="score-pill score-high">{co.convictionScore.toFixed(1)}</span>
                </td>
                <td className="num mono" style={{ fontWeight: 700, color: co.avgAlphaPct >= 0 ? 'var(--accent-emerald)' : 'var(--accent-crimson)' }}>
                  {formatSignedPct(co.avgAlphaPct)}
                </td>
                <td className="num mono">{co.evEbitda ? `${co.evEbitda.toFixed(1)}x` : '—'}</td>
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
