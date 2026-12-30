import type { Metadata } from 'next';
import { getCoverageCards, getEvents, getLiveStore } from '@/lib/repository';
import { freeCutoff } from '@/lib/signals';
import { SITE_URL } from '@/lib/format';
import { PortfolioDesk } from '@/components/PortfolioDesk';

export const metadata: Metadata = {
  title: 'Your portfolio',
  description:
    'Paste the stocks you own. See who has pitched or shorted them, which SEC checks fail, what insiders did, and set your own rules for changing your mind.',
  alternates: { canonical: `${SITE_URL}/portfolio` },
};

export default function PortfolioPage() {
  const asOf = getLiveStore().lastUpdatedAt;
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>What are people saying about the stocks you own?</h1>
        <p>
          Add your holdings and we line them up against every pitch, short report, SEC check and insider purchase we track.
          Nothing here is a recommendation.
        </p>
      </header>
      <PortfolioDesk coverage={getCoverageCards()} events={getEvents().slice(0, 150)} cutoff={freeCutoff(asOf)} />
    </div>
  );
}
