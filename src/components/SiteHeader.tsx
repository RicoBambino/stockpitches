'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, ChevronDown, Menu, X } from 'lucide-react';
import { SearchDialog } from '@/components/SearchDialog';
import { useInbox } from '@/context/InboxContext';
import { usePro } from '@/context/ProContext';
import { formatSignedPct } from '@/lib/format';
import { TRIAL_DAYS } from '@/lib/plans';
import styles from './SiteHeader.module.css';

interface Item {
  href: string;
  label: string;
  note?: string;
}

const FIRST: Item[] = [
  { href: '/', label: 'Ideas' },
  { href: '/setups', label: 'Setups' },
  { href: '/authors', label: 'Scoreboard' },
  { href: '/signals', label: 'Signals' },
];

const TOOLS: { title: string; items: Item[] }[] = [
  {
    title: 'Find ideas',
    items: [
      { href: '/map', label: 'Market map', note: 'Every stock on one page' },
      { href: '/screener', label: 'Screener', note: 'Filter stocks your way' },
      { href: '/shorts', label: 'Short reports', note: 'The case against' },
      { href: '/insiders', label: 'Insider buying', note: 'Across every US stock' },
      { href: '/calendar', label: 'Calendar', note: 'Reports and milestones ahead' },
      { href: '/results', label: 'Results', note: 'What the latest reports changed' },
      { href: '/dividends', label: 'Dividends', note: 'Who can pay, and who cannot' },
    ],
  },
  {
    title: 'Test an idea',
    items: [
      { href: '/check', label: 'Check a newsletter', note: 'Before you pay for one' },
      { href: '/valuation', label: 'What has to be true', note: 'The growth a price needs' },
      { href: '/compare', label: 'Compare stocks', note: 'Up to four side by side' },
      { href: '/timing', label: 'Is it too late?', note: 'How calls do as they age' },
      { href: '/simulator', label: 'Simulator', note: 'Test rules on past calls' },
    ],
  },
  {
    title: 'Look back',
    items: [
      { href: '/replay', label: 'What we would have told you', note: 'A year of alerts for your stocks' },
      { href: '/review', label: 'Year in review', note: 'The best and worst calls' },
      { href: '/authors/compare', label: 'Compare authors', note: 'Records side by side' },
      { href: '/brief', label: 'Weekly brief', note: 'The week in one page' },
      { href: '/methodology', label: 'How scoring works', note: 'The rules behind every number' },
    ],
  },
];

const LAST: Item[] = [
  { href: '/portfolio', label: 'Portfolio' },
  { href: '/pricing', label: 'Pricing' },
];

export interface RibbonItem {
  id: string;
  slug: string;
  ticker: string;
  direction: 'long' | 'short';
  alphaPct: number;
}

/** A plain list of links behind a button. Escape, a click elsewhere or tabbing out closes it. */
function ToolsMenu({ pathname, isActive }: { pathname: string; isActive: (href: string) => boolean }) {
  const [openOn, setOpenOn] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = openOn === pathname;

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpenOn(null);
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [open]);

  return (
    <div
      ref={wrap}
      className={styles.tools}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        setOpenOn(null);
        button.current?.focus();
      }}
      onBlur={(e) => e.relatedTarget && !wrap.current?.contains(e.relatedTarget) && setOpenOn(null)}
    >
      <button
        ref={button}
        type="button"
        className={`${styles.link} ${TOOLS.some((g) => g.items.some((t) => isActive(t.href))) ? styles.current : ''}`}
        aria-expanded={open}
        aria-controls="tools-menu"
        onClick={() => setOpenOn(open ? null : pathname)}
      >
        Tools <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div id="tools-menu" className={styles.toolsMenu}>
          {TOOLS.map((g) => (
            <div key={g.title}>
              <h2>{g.title}</h2>
              <ul>
                {g.items.map((t) => (
                  <li key={t.href}>
                    <Link href={t.href} aria-current={isActive(t.href) ? 'page' : undefined} onClick={() => setOpenOn(null)}>
                      <strong>{t.label}</strong>
                      <span>{t.note}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function InboxLink() {
  const { status, unread } = useInbox();
  if (status === 'empty') return null;
  return (
    <Link href="/portfolio/inbox" className={styles.bell} aria-label={unread ? `Inbox, ${unread} unread` : 'Inbox'}>
      <Bell size={19} aria-hidden="true" />
      {unread > 0 && <span aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
    </Link>
  );
}

export function SiteHeader({ ribbon }: { ribbon: RibbonItem[] }) {
  const pathname = usePathname();
  const { isPro, authenticated, entitlement, signOut, setViewAsPro, portfolio } = usePro();
  // Remembering where the menu was opened closes it on navigation without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  const link = (item: Item) => (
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
            {FIRST.map(link)}
            <ToolsMenu pathname={pathname} isActive={isActive} />
            {LAST.map(link)}
          </nav>

          <div className={styles.actions}>
            <SearchDialog />
            <InboxLink />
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
                  Try Pro<span className="hide-mobile"> free</span>
                  <span className={styles.trial}> for {TRIAL_DAYS} days</span>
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
            {[...FIRST, ...LAST].map(link)}
            {TOOLS.map((g) => (
              <div key={g.title} className={styles.menuGroup}>
                <h2>{g.title}</h2>
                {g.items.map(link)}
              </div>
            ))}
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
