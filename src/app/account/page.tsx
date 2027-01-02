import type { Metadata } from 'next';
import Link from 'next/link';
import { isSupabaseConfigured } from '@/lib/supabase/server';
import { AccountPanel } from './AccountPanel';
import { PreviewDownloads } from './Downloads';
import styles from './account.module.css';

export const metadata: Metadata = {
  title: 'Your account',
  description: 'Your plan, your emails and your API keys.',
  robots: { index: false, follow: false },
};

function NotConnected() {
  return (
    <>
      <header className="page-head">
        <h1>Your account</h1>
      </header>
      <section className={`card ${styles.block}`}>
        <h2>Accounts are not connected on this site yet</h2>
        <p className={styles.text}>
          You are not missing anything. Signing in, billing and email start working here once accounts are switched on.
          Until then your portfolio is kept in this browser, and everything that is free to read stays free to read.
        </p>
        <div className={styles.actions}>
          <Link href="/portfolio" className="btn btn-primary">
            Open my portfolio
          </Link>
          <Link href="/pricing" className="btn btn-secondary">
            See what Pro includes
          </Link>
        </div>
      </section>
      <PreviewDownloads />
    </>
  );
}

export default function AccountPage() {
  return (
    <div className={`container page-shell ${styles.shell}`}>{isSupabaseConfigured() ? <AccountPanel /> : <NotConnected />}</div>
  );
}
