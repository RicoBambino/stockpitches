import type { Metadata } from 'next';
import { MyResults } from '@/components/MyResults';
import { SITE_URL } from '@/lib/format';
import { getStockOptions } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Your results against the index',
  description:
    'See whether your stocks beat the S&P 500, by putting the same dollars into the index on the same days you bought. Dividends included.',
  alternates: { canonical: `${SITE_URL}/portfolio/results` },
};

export default function MyResultsPage() {
  return (
    <>
      <header className="page-head">
        <h1>Are you beating the index?</h1>
        <p>We put the same dollars into the S&amp;P 500 on the days you bought, and compare. Dividends count on both sides.</p>
      </header>
      <MyResults stocks={getStockOptions()} />
    </>
  );
}
