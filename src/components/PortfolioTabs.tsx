'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useInbox } from '@/context/InboxContext';
import styles from './PortfolioTabs.module.css';

const TABS = [
  { href: '/portfolio', label: 'Stocks' },
  { href: '/portfolio/inbox', label: 'Inbox' },
  { href: '/portfolio/alerts', label: 'Alerts' },
  { href: '/portfolio/checkup', label: 'Checkup' },
  { href: '/portfolio/calls', label: 'My calls' },
];

export function PortfolioTabs() {
  const pathname = usePathname();
  const { unread } = useInbox();
  return (
    <nav className={styles.tabs} aria-label="Your portfolio">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={pathname === t.href ? 'page' : undefined}>
          {t.label}
          {t.href === '/portfolio/inbox' && unread > 0 && (
            <span className={styles.count}>
              {unread}
              <span className="visually-hidden"> unread</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
