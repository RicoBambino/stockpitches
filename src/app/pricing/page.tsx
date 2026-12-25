import type { Metadata } from 'next';
import { PricingCards } from '@/components/PricingCards';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Pricing — Free Metered Dossiers & $7/mo Reader Pass',
  description:
    'Read 2 complete Decision Dossiers free every month plus showcase deep dives, or unlock unlimited SEC XBRL Living Thesis dossiers and Form 4 insider tracking for $7/mo ($59/yr; Founding Pass $39/yr).',
  alternates: { canonical: `${SITE_URL}/pricing` },
};

export default function PricingPage() {
  return (
    <div className="container page-shell">
      <div style={{ textAlign: 'center', maxWidth: 680, margin: '0 auto 30px' }}>
        <div className="hero-eyebrow">Impulse-Friendly Research Pricing</div>
        <h1 className="dossier-title" style={{ marginTop: 6 }}>
          Know if a stock pitch&apos;s thesis is still true — for $7/mo.
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 16, margin: '10px 0 0' }}>
          Read our full showcase dossiers and 2 free metered picks every month. Upgrade to the
          Reader Pass for unlimited SEC XBRL claim tracking, Form 4 insider buys/sells, and alerts.
        </p>
      </div>

      <PricingCards />
    </div>
  );
}
