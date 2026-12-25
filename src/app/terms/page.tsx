import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Terms of Service',
  alternates: { canonical: `${SITE_URL}/terms` },
};

export default function TermsPage() {
  return (
    <div className="container page-shell" style={{ maxWidth: 820 }}>
      <h1 className="dossier-title">Terms of Service</h1>
      <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Effective Date: December 24, 2026</p>
      <div className="dossier-card" style={{ marginTop: 18 }}>
        <h2>1. Informational Research Only</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          StockPitches.com provides equity research tracking, SEC filing summaries, and performance
          analytics strictly for informational and educational purposes. Nothing on StockPitches.com
          constitutes personalized investment advice, legal advice, tax advice, or an offer or
          solicitation to buy or sell any security.
        </p>
        <h2>2. Subscriptions, Renewals &amp; Cancellation</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          Paid Reader Pass (Pro) memberships are billed monthly ($7/mo) or annually ($59/yr, or
          $39/yr for Founding Members) via Stripe. You may cancel or modify your subscription at
          any time through the Stripe Billing Portal on the Pricing page; access continues through
          the end of your paid billing period.
        </p>
        <h2>3. Attribution &amp; Third-Party Links</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          StockPitches.com operates as an independent financial research index and performance
          tracker. We link directly to third-party publishers (with referral attribution parameters)
          and display only factual metadata, public-domain SEC filing data, and brief identifying
          excerpts. We never bypass paywalls or republish full third-party articles. All copyrights
          in original articles remain solely with their respective authors and publishers, and
          listing on StockPitches.com does not imply endorsement or affiliation.
        </p>
        <h2 id="author-removal">4. Author Profile Claims &amp; 24-Hour Removal / DMCA Policy</h2>
        <p style={{ color: 'var(--text-secondary)' }}>
          Are you a newsletter author, fund manager, or publisher listed on StockPitches.com? You
          can claim your profile, update attribution details, or request immediate removal of your
          publication&apos;s excerpts and RSS feed at any time by emailing{' '}
          <a href="mailto:editorial@stockpitches.com" className="section-link">
            editorial@stockpitches.com
          </a>{' '}
          with the subject line <code>Author Removal / DMCA</code> and the relevant URL(s). We
          honor verified author opt-out and DMCA takedown requests within <strong>24 hours</strong>.
        </p>
      </div>
    </div>
  );
}
