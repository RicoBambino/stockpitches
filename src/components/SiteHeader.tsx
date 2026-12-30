'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { usePro } from '@/context/ProContext';
import { formatSignedPct } from '@/lib/format';
import { TRIAL_DAYS } from '@/lib/plans';
import styles from './SiteHeader.module.css';

const PRIMARY = [
  { href: '/', label: 'Ideas' },
  { href: '/setups', label: 'Setups' },
  { href: '/authors', label: 'Scoreboard' },
  { href: '/simulator', label: 'Simulator' },
  { href: '/signals', label: 'Signals' },
  { href: '/portfolio', label: 'Portfolio' },
  { href: '/pricing', label: 'Pricing' },
];

const MORE = [
  { href: '/shorts', label: 'Short reports' },
  { href: '/insiders', label: 'Insider buying' },
  { href: '/brief', label: 'Weekly brief' },
  { href: '/methodology', label: 'How scoring works' },
];

export interface RibbonItem {
  id: string;
  slug: string;
  ticker: string;
  direction: 'long' | 'short';
  alphaPct: number;
}

export function SiteHeader({ ribbon }: { ribbon: RibbonItem[] }) {
  const pathname = usePathname();
  const { isPro, authenticated, entitlement, signOut, setViewAsPro, portfolio } = usePro();
  // Remembering where the menu was opened closes it on navigation without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  const link = (item: { href: string; label: string }) => (
    <Link
      key={item.href}
      href={item.href}
      aria-current={isActive(item.href) ? 'page' : undefined}
      className={styles.link}
      onClick={() => setOpenOn(null)}
    >
      {item.label}
      {item.href === '/portfolio' && portfolio.positions.length > 0 && (
        <span className={styles.count}>{portfolio.positions.length}</span>
      )}
    </Link>
  );

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      {entitlement.canPreview && (
        <div className={styles.preview} role="region" aria-label="Preview">
          <span>{entitlement.viewingAsPro ? 'You are seeing the site as a subscriber.' : 'You are seeing the site as a free visitor.'}</span>
          <button type="button" onClick={() => setViewAsPro(!entitlement.viewingAsPro)}>
            {entitlement.viewingAsPro ? 'View as a free visitor' : 'View as a subscriber'}
          </button>
        </div>
      )}
      <div className={styles.ribbon} role="region" aria-label="Latest calls">
        <div className={`container ${styles.ribbonInner}`}>
          <span className={styles.ribbonLabel}>Latest scored calls, versus the index</span>
          {ribbon.map((item) => (
            <Link key={item.id} href={`/stocks/${item.slug}`} className={styles.chip}>
              <strong>{item.ticker}</strong>
              <span>{item.direction}</span>
              <span className={item.alphaPct >= 0 ? styles.chipUp : styles.chipDown}>{formatSignedPct(item.alphaPct)}</span>
            </Link>
          ))}
        </div>
      </div>

      <header className={styles.header}>
        <div className={`container ${styles.inner}`}>
          <Link href="/" className="brand-mark" aria-label="StockPitches home">
            <span className="brand-monogram">S</span>
            <span className="brand-name">StockPitches</span>
          </Link>

          <nav className={styles.nav} aria-label="Main">
            {PRIMARY.map(link)}
          </nav>

          <div className={styles.actions}>
            {authenticated ? (
              <Link href="/account" className={`btn btn-ghost btn-sm ${isPro ? '' : styles.signIn}`}>
                Account
              </Link>
            ) : (
              <Link href="/login" className={`btn btn-ghost btn-sm ${styles.signIn}`}>
                Sign in
              </Link>
            )}
            {!isPro && (
              <Link href="/pricing" className="btn btn-emerald btn-sm">
                <span>
                  Try Pro free<span className="hide-mobile"> for {TRIAL_DAYS} days</span>
                </span>
              </Link>
            )}
            <button
              type="button"
              className={styles.menuButton}
              aria-expanded={open}
              aria-controls="site-menu"
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => setOpenOn(open ? null : pathname)}
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
        {open && (
          <nav id="site-menu" className={`container ${styles.menu}`} aria-label="Menu">
            {[...PRIMARY, ...MORE].map(link)}
            {authenticated ? (
              <>
                {link({ href: '/account', label: 'Account' })}
                <button type="button" className={styles.link} onClick={signOut}>
                  Sign out
                </button>
              </>
            ) : (
              link({ href: '/login', label: 'Sign in' })
            )}
          </nav>
        )}
      </header>
    </>
  );
}
