import type { Metadata } from 'next';
import { AlertsDesk } from '@/components/AlertsDesk';
import { PrivateLinks } from '@/components/PrivateLinks';
import { SITE_URL } from '@/lib/format';
import { getCoverageCards } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Your alerts',
  description: 'Prices, checks and screens you asked us to watch.',
  alternates: { canonical: `${SITE_URL}/portfolio/alerts` },
};

export default function AlertsPage() {
  return (
    <>
      <header className="page-head">
        <h1>What should we watch for you?</h1>
        <p>Set a price, a number from the filings, or a whole screen. We look after every update and tell you once.</p>
      </header>
      <AlertsDesk coverage={getCoverageCards()} />
      <div className="section">
        <PrivateLinks />
      </div>
    </>
  );
}
