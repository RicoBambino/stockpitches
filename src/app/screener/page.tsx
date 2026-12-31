import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Screener } from '@/components/Screener';
import { formatDay, SITE_URL } from '@/lib/format';
import { getCoverageCards, getLiveStore } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Stock screener',
  description:
    'Filter stocks by who pitched or shorted them, whether the filings back it up, insider buying, growth and valuation. Save a screen and hear when a new stock matches.',
  alternates: { canonical: `${SITE_URL}/screener` },
};

export default function ScreenerPage() {
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>Screener</h1>
        <p>Combine what people say about a stock with what its filings show. Every match is free to see.</p>
      </header>
      <Suspense fallback={<div className="card muted" style={{ minHeight: '100vh' }}>Loading the screener</div>}>
        <Screener cards={getCoverageCards()} />
      </Suspense>
      <p className="muted small">
        Figures come from SEC filings and the last close, updated {formatDay(getLiveStore().lastUpdatedAt)}. A stock without a
        figure never matches a filter on it. We only cover stocks that an author we track has written about.
      </p>
    </div>
  );
}
