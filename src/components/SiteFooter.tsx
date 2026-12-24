import Link from 'next/link';
import { getTaxonomyFacets } from '@/lib/repository';
import { THEME_DESCRIPTIONS } from '@/lib/format';

export function SiteFooter() {
  const facets = getTaxonomyFacets();

  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                marginBottom: 12,
              }}
            >
              <span
                className="brand-monogram"
                style={{ background: '#ffffff', color: '#0d1520' }}
              >
                S
              </span>
              <span style={{ fontSize: 18, fontWeight: 700, color: '#ffffff' }}>
                StockPitches.com
              </span>
            </div>
            <p style={{ fontSize: 13.5, lineHeight: 1.6, margin: '0 0 14px', color: '#94a3b8' }}>
              Autonomous stock pitch intelligence. We aggregate global equity research from
              high-alpha fund managers and independent analysts, verify fundamentals against
              SEC filings, and score every stock objectively.
            </p>
            <div style={{ display: 'flex', gap: 14, fontSize: 13 }}>
              <Link href="/engine" style={{ color: '#34d399', fontWeight: 600 }}>
                Live Engine Status →
              </Link>
              <Link href="/sitemap.xml" style={{ color: '#94a3b8' }}>
                XML Sitemap
              </Link>
            </div>
          </div>

          <div>
            <h3 className="footer-heading">Browse by Theme</h3>
            <ul className="footer-links">
              {Object.entries(THEME_DESCRIPTIONS).map(([slug, info]) => (
                <li key={slug}>
                  <Link href={`/themes/${slug}`}>{info.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="footer-heading">Browse by Sector</h3>
            <ul className="footer-links">
              {facets.sectors.slice(0, 7).map((sector) => (
                <li key={sector.slug}>
                  <Link href={`/sectors/${sector.slug}`}>
                    {sector.name} ({sector.count})
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="footer-heading">Browse by Market</h3>
            <ul className="footer-links">
              {facets.countries.slice(0, 7).map((country) => (
                <li key={country.slug}>
                  <Link href={`/countries/${country.slug}`}>
                    {country.name} ({country.count})
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="footer-disclaimer">
          <strong>Important Research Disclosure:</strong> StockPitches.com is an automated
          financial information and research aggregation platform. All Conviction Scores,
          return-since-pitch calculations, AI dossiers, and third-party pitch summaries are
          provided strictly for informational and educational purposes and do not constitute
          personalized investment advice, a solicitation, or a recommendation to buy or sell
          any security. Always verify filings and consult a licensed financial advisor.
          <div style={{ marginTop: 10 }}>
            © 2026 StockPitches.com. All rights reserved.
          </div>
        </div>
      </div>
    </footer>
  );
}
