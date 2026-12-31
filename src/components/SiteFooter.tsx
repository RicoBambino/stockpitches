import Link from 'next/link';
import { getTaxonomyFacets } from '@/lib/repository';

const RESEARCH = [
  ['/setups', 'Setups'],
  ['/authors', 'Author scoreboard'],
  ['/screener', 'Stock screener'],
  ['/compare', 'Compare stocks'],
  ['/calendar', 'Calendar'],
  ['/simulator', 'Strategy simulator'],
  ['/shorts', 'Short reports'],
  ['/insiders', 'Insider buying'],
  ['/brief', 'Weekly brief'],
];

const TRUST = [
  ['/methodology', 'How scoring works'],
  ['/corrections', 'Corrections'],
  ['/engine', 'Data status'],
  ['/disclaimer', 'Disclaimer'],
  ['/terms#author-removal', 'For authors'],
  ['/terms', 'Terms'],
  ['/privacy', 'Privacy'],
];

function Links({ title, items }: { title: string; items: string[][] }) {
  return (
    <div>
      <h2 className="footer-heading">{title}</h2>
      <ul className="footer-links">
        {items.map(([href, label]) => (
          <li key={href}>
            <Link href={href}>{label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SiteFooter() {
  const sectors = getTaxonomyFacets().sectors.slice(0, 8).map((s) => [`/sectors/${s.slug}`, s.name]);
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <p className="serif" style={{ margin: '0 0 8px', fontSize: 24, color: '#ffffff' }}>
              Every stock pitch, scored.
            </p>
            <p style={{ margin: 0, maxWidth: 320, fontSize: 14, color: '#94a3b8' }}>
              Losing calls stay on the page. Nobody pays to be listed, and nobody can pay to be ranked.
            </p>
          </div>
          <Links title="Research" items={RESEARCH} />
          <Links title="Sectors" items={sectors} />
          <Links title="About" items={TRUST} />
        </div>
        <p className="footer-disclaimer">
          StockPitches publishes the same information to every reader. It is not investment advice, and it does not know
          your circumstances. Returns are hypothetical, measured from the first market open after publication, and past
          results do not predict future ones. © 2026 StockPitches.com
        </p>
      </div>
    </footer>
  );
}
