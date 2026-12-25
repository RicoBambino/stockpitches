import type { Metadata } from 'next';
import { PricingCards } from '@/components/PricingCards';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Pricing — Free Directory & Pro Living Thesis Tracker ($19/mo)',
  description:
    'Browse verified US & Canadian small-cap stock pitches free forever, or upgrade to Pro ($19/mo or $179/yr; Founding Member $129/yr) for Living Thesis SEC claim tracking, Thesis Broken alerts, and Portfolio Radar.',
  alternates: { canonical: `${SITE_URL}/pricing` },
};

export default function PricingPage() {
  return (
    <div className="container page-shell">
      <div style={{ textAlign: 'center', maxWidth: 680, margin: '0 auto 30px' }}>
        <div className="hero-eyebrow">Simple, Transparent Pricing</div>
        <h1 className="dossier-title" style={{ marginTop: 6 }}>
          Know if a stock pitch&apos;s thesis is still true today.
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 16, margin: '10px 0 0' }}>
          Search verified public pitches free forever. Upgrade to Pro for automated SEC XBRL
          claim tracking, Thesis Broken alerts, full Conviction Leaderboard rankings, and API access.
        </p>
      </div>

      <PricingCards />
    </div>
  );
}
