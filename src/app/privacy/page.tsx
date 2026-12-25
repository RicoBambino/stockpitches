import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  alternates: { canonical: `${SITE_URL}/privacy` },
};

export default function PrivacyPage() {
  return (
    <div className="container page-shell" style={{ maxWidth: 820 }}>
      <h1 className="dossier-title">Privacy Policy</h1>
      <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Effective Date: December 24, 2026</p>
      <div className="dossier-card" style={{ marginTop: 18 }}>
        <h2>1. Data We Collect</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          When you sign in or subscribe to StockPitches.com, we collect your email address,
          optional display name, watchlist tickers, and Stripe subscription identifiers. Payment
          card details are processed exclusively by Stripe and never stored on our servers.
        </p>
        <h2>2. How We Use Your Data</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          We use your email solely for authentication (magic links), double opt-in Weekly Thesis
          Check digests, Pro Thesis Broken alerts, and billing receipts. We never sell or rent
          subscriber emails or portfolio watchlists to third parties.
        </p>
        <h2>3. Deletion &amp; Unsubscribe</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          Every email includes a one-click unsubscribe link. To permanently delete your account
          and all associated watchlist data, email privacy@stockpitches.com.
        </p>
      </div>
    </div>
  );
}
