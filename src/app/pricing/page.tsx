import type { Metadata } from 'next';
import { PricingCards } from '@/components/PricingCards';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Pricing — Free Directory, Pro ($29/mo) & Institutional API',
  description:
    'Transparent membership plans for StockPitches.com. Browse the stock pitch database free forever or upgrade to Pro ($29/mo or $249/yr) for the full Best Stocks leaderboard and unlimited AI dossiers.',
  alternates: { canonical: `${SITE_URL}/pricing` },
};

export default function PricingPage() {
  return (
    <div className="container page-shell">
      <div style={{ textAlign: 'center', maxWidth: 680, margin: '0 auto 30px' }}>
        <div className="hero-eyebrow">Simple, High-ROI Membership</div>
        <h1 className="dossier-title" style={{ marginTop: 6 }}>
          Institutional research edge for less than one newsletter.
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 16, margin: '10px 0 0' }}>
          Keep browsing the global directory free forever, or unlock the autonomous Best Stocks
          Conviction Leaderboard, unlimited AI Bull vs. Bear dossiers, and verified alpha tracking.
        </p>
      </div>

      <PricingCards />
    </div>
  );
}
