import Link from 'next/link';
import { ThemeChoice } from '@/components/ThemeChoice';
import { getTaxonomyFacets } from '@/lib/repository';

const RESEARCH = [
  ['/setups', 'Setups'],
  ['/setups/record', 'Our own record'],
  ['/authors', 'Author scoreboard'],
  ['/map', 'Market map'],
  ['/screener', 'Stock screener'],
  ['/compare', 'Compare stocks'],
  ['/valuation', 'What has to be true'],
  ['/calendar', 'Calendar'],
  ['/results', 'Latest results'],
  ['/dividends', 'Dividends'],
  ['/replay', 'A year of alerts'],
  ['/timing', 'Is it too late?'],
  ['/simulator', 'Strategy simulator'],
  ['/shorts', 'Short reports'],
  ['/insiders', 'Insider buying'],
  ['/check', 'Check a newsletter'],
  ['/brief', 'Weekly brief'],
  ['/review', 'Year in review'],
];

const TRUST = [
  ['/methodology', 'How scoring works'],
  ['/corrections', 'Corrections'],
  ['/engine', 'Data status'],
  ['/feed.xml', 'RSS feed'],
  ['/disclaimer', 'Disclaimer'],
  ['/authors/desk', 'For authors'],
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
            {href.endsWith('.xml') ? <a href={href}>{label}</a> : <Link href={href}>{label}</Link>}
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
            <ThemeChoice />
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
