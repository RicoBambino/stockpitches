'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Crown, LogIn, LogOut, Sparkles } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import type { Company } from '@/lib/types';
import { formatSignedPct } from '@/lib/format';

const NAV_ITEMS = [
  { href: '/', label: 'Database' },
  { href: '/best-stocks', label: 'Living Theses' },
  { href: '/authors', label: 'Authors' },
  { href: '/watchlist', label: 'Portfolio Radar' },
  { href: '/methodology', label: 'Methodology' },
  { href: '/pricing', label: 'Pricing' },
];

export function SiteHeader({ topMovers }: { topMovers: Company[] }) {
  const pathname = usePathname();
  const { isPro, authenticated, entitlement, signOut, watchlist } = usePro();

  return (
    <>
      <div className="ticker-ribbon">
        <div className="container ticker-ribbon-inner">
          <span className="ticker-ribbon-label">Verified US/CA Small &amp; Mid-Cap Pitches</span>
          {topMovers.slice(0, 7).map((co) => (
            <Link key={co.id} href={`/stocks/${co.slug}`} className="ticker-chip">
              <span className="ticker-chip-sym mono">{co.ticker}</span>
              <span className="ticker-chip-score mono">${co.currentPrice.toFixed(2)}</span>
              <span
                className={`mono ${
                  co.avgAlphaPct >= 0 ? 'ticker-chip-pos' : 'ticker-chip-neg'
                }`}
              >
                {formatSignedPct(co.avgAlphaPct)} vs {co.benchmarkTicker}
              </span>
            </Link>
          ))}
        </div>
      </div>

      <header className="site-header">
        <div className="container header-inner">
          <Link href="/" className="brand-mark" aria-label="StockPitches.com home">
            <span className="brand-monogram">S</span>
            <span className="brand-name">
              StockPitches<span className="brand-tld">.com</span>
            </span>
          </Link>

          <nav className="nav-links" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === '/'
                  ? pathname === '/'
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`nav-link ${active ? 'nav-link-active' : ''}`}
                >
                  {item.label}
                  {item.href === '/watchlist' && watchlist.length > 0 && (
                    <span
                      className="mono"
                      style={{
                        marginLeft: 5,
                        fontSize: 11,
                        padding: '1px 5px',
                        borderRadius: 999,
                        background: 'var(--bg-subtle)',
                      }}
                    >
                      {watchlist.length}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="header-actions">
            {authenticated ? (
              <>
                <span className="hide-mobile" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  {entitlement.email}
                </span>
                <button
                  type="button"
                  onClick={signOut}
                  className="btn btn-ghost btn-sm"
                  aria-label="Sign out"
                >
                  <LogOut size={14} />
                  <span className="hide-mobile">Sign out</span>
                </button>
              </>
            ) : (
              <Link href="/login" className="btn btn-ghost btn-sm">
                <LogIn size={14} />
                Sign in
              </Link>
            )}

            {isPro ? (
              <Link href="/pricing" className="btn btn-emerald btn-sm">
                <Crown size={14} />
                Pro
              </Link>
            ) : (
              <Link href="/pricing" className="btn btn-primary btn-sm">
                <Sparkles size={14} />
                Reader Pass — $7/mo
              </Link>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
