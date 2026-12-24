'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bookmark, Crown, Sparkles } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import type { Company } from '@/lib/types';
import { formatSignedPct } from '@/lib/format';

const NAV_ITEMS = [
  { href: '/', label: 'Database' },
  { href: '/best-stocks', label: 'Best Stocks' },
  { href: '/authors', label: 'Authors & Funds' },
  { href: '/engine', label: 'Engine' },
  { href: '/watchlist', label: 'Watchlist' },
  { href: '/pricing', label: 'Pricing' },
];

export function SiteHeader({ topMovers }: { topMovers: Company[] }) {
  const pathname = usePathname();
  const { isPro, watchlist } = usePro();

  return (
    <>
      {/* Quartz Markets-inspired Live Conviction Ribbon */}
      <div className="ticker-ribbon">
        <div className="container ticker-ribbon-inner">
          <span className="ticker-ribbon-label">Autonomous Top Conviction</span>
          {topMovers.slice(0, 8).map((co) => (
            <Link key={co.id} href={`/stocks/${co.slug}`} className="ticker-chip">
              <span className="ticker-chip-sym mono">{co.ticker}</span>
              <span className="ticker-chip-score mono">{co.convictionScore}</span>
              <span
                className={`mono ${
                  co.avgAlphaPct >= 0 ? 'ticker-chip-pos' : 'ticker-chip-neg'
                }`}
              >
                {formatSignedPct(co.avgAlphaPct)} α
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* Main Sticky Header */}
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
            <Link href="/watchlist" className="btn btn-ghost btn-sm" aria-label="Watchlist">
              <Bookmark size={14} />
              <span className="hide-mobile">Saved</span>
            </Link>
            {isPro ? (
              <Link href="/pricing" className="btn btn-emerald btn-sm">
                <Crown size={14} />
                Pro Active
              </Link>
            ) : (
              <Link href="/pricing" className="btn btn-primary btn-sm">
                <Sparkles size={14} />
                Upgrade to Pro
              </Link>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
