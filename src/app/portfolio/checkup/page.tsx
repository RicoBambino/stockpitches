import type { Metadata } from 'next';
import { CheckupDesk } from '@/components/CheckupDesk';
import { SITE_URL } from '@/lib/format';
import { getCoverageCards, getLiveStore } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Portfolio checkup',
  description: 'See where your money is concentrated, which of your stocks fail their SEC checks, and who has bet against them.',
  alternates: { canonical: `${SITE_URL}/portfolio/checkup` },
};

export default function CheckupPage() {
  return (
    <>
      <header className="page-head">
        <h1>What stands out in your portfolio?</h1>
        <p>Facts about your mix, most pressing first. None of it is a recommendation to buy or sell.</p>
      </header>
      <CheckupDesk coverage={getCoverageCards()} asOf={getLiveStore().lastUpdatedAt} />
    </>
  );
}
