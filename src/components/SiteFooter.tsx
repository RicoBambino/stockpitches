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
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <span className="brand-monogram" style={{ background: '#ffffff', color: '#0d1520' }}>
                S
              </span>
              <span style={{ fontSize: 18, fontWeight: 700, color: '#ffffff' }}>
                StockPitches.com
              </span>
            </div>
            <p style={{ fontSize: 13.5, lineHeight: 1.6, margin: '0 0 14px', color: '#94a3b8' }}>
              Living Thesis Tracking for US &amp; Canadian small- and mid-cap stock pitches.
              Every pitch is verified against its original source, benchmarked from next-day
              open, and audited against official SEC EDGAR filings.
            </p>
            <div style={{ display: 'flex', gap: 14, fontSize: 13, flexWrap: 'wrap' }}>
              <Link href="/methodology" style={{ color: '#34d399', fontWeight: 600 }}>
                Methodology →
              </Link>
              <Link href="/corrections" style={{ color: '#94a3b8' }}>
                Corrections Log
              </Link>
              <Link href="/engine" style={{ color: '#94a3b8' }}>
                Engine Status
              </Link>
            </div>
          </div>

          <div>
            <h3 className="footer-heading">Browse by Theme</h3>
            <ul className="footer-links">
              {Object.entries(THEME_DESCRIPTIONS).slice(0, 6).map(([slug, info]) => (
                <li key={slug}>
                  <Link href={`/themes/${slug}`}>{info.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="footer-heading">Browse by Sector</h3>
            <ul className="footer-links">
              {facets.sectors.slice(0, 6).map((sector) => (
                <li key={sector.slug}>
                  <Link href={`/sectors/${sector.slug}`}>
                    {sector.name} ({sector.count})
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="footer-heading">Trust &amp; Legal</h3>
            <ul className="footer-links">
              <li><Link href="/methodology">Return &amp; Thesis Methodology</Link></li>
              <li><Link href="/corrections">Public Corrections Log</Link></li>
              <li><Link href="/disclaimer">Financial Research Disclaimer</Link></li>
              <li><Link href="/terms#author-removal">Author Claim &amp; Removal / DMCA</Link></li>
              <li><Link href="/terms">Terms of Service</Link></li>
              <li><Link href="/privacy">Privacy Policy</Link></li>
            </ul>
          </div>
        </div>

        <div className="footer-disclaimer">
          <strong>Important Research Disclosure:</strong> StockPitches.com is an independent
          financial research tracking platform. All Living Thesis evaluations, return-since-pitch
          calculations (measured from next trading day open), and third-party excerpts are
          provided strictly for informational purposes and do not constitute investment advice
          or a recommendation to buy or sell any security.
          <div style={{ marginTop: 10 }}>
            © 2026 StockPitches.com. All rights reserved.
          </div>
        </div>
      </div>
    </footer>
  );
}
