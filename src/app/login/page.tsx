import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { isSupabaseConfigured } from '@/lib/supabase/server';
import { LoginForm } from './LoginForm';
import styles from './login.module.css';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in with a link we send to your email. No password needed.',
  robots: { index: false, follow: true },
};

export default function LoginPage() {
  const connected = isSupabaseConfigured();
  return (
    <div className={`container page-shell ${styles.shell}`}>
      <div className={`card ${styles.card}`}>
        <h1 className="display">Sign in</h1>
        {connected ? (
          <>
            <p className={styles.lead}>We send you a link by email. There is no password to remember, and new accounts start the same way.</p>
            <Suspense fallback={<div className={styles.form} aria-hidden="true" />}>
              <LoginForm />
            </Suspense>
            <p className={`muted small ${styles.terms}`}>
              By signing in you agree to the{' '}
              <Link href="/terms" className="text-link">
                terms
              </Link>{' '}
              and the{' '}
              <Link href="/privacy" className="text-link">
                privacy policy
              </Link>
              .
            </p>
          </>
        ) : (
          <div className={styles.offline}>
            <p className={styles.lead}>
              Accounts are not connected on this site yet. You do not need one to look around, and your portfolio is kept in this
              browser.
            </p>
            <Link href="/portfolio" className="btn btn-primary">
              Open my portfolio
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
