import type { Metadata } from 'next';
import { getCoverageCards } from '@/lib/repository';
import { SITE_URL } from '@/lib/format';
import { brokerKeys } from '@/lib/broker';
import { BrokerLink } from '@/components/BrokerLink';
import { PortfolioDesk } from '@/components/PortfolioDesk';

export const metadata: Metadata = {
  title: 'Your portfolio',
  description:
    'Paste the stocks you own. See who has pitched or shorted them, which SEC checks fail, what insiders did, and set your own rules for changing your mind.',
  alternates: { canonical: `${SITE_URL}/portfolio` },
};

export default function PortfolioPage() {
  return (
    <>
      <header className="page-head">
        <h1>What are people saying about the stocks you own?</h1>
        <p>
          Add your holdings and we line them up against every pitch, short report, SEC check and insider purchase we track.
          Nothing here is a recommendation.
        </p>
      </header>
      {brokerKeys() && <BrokerLink />}
      <PortfolioDesk coverage={getCoverageCards()} />
    </>
  );
}
