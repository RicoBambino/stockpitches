import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MarketMap } from '@/components/MarketMap';
import { SITE_URL } from '@/lib/format';
import { toMapTile } from '@/lib/market-map';
import { getCoverageCards, getDailyBars } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Market map of pitched stocks',
  description:
    'Every stock independent authors have written about, grouped by sector and colored by how the newest call, the price or our signal is doing.',
  alternates: { canonical: `${SITE_URL}/map` },
};

export default function MapPage() {
  const tiles = getCoverageCards().map((card) => {
    const bars = getDailyBars(card.ticker);
    return toMapTile(card, (sessions) => {
      const then = bars.at(-1 - sessions);
      return then && then.adjClose > 0 ? Math.round((bars.at(-1)!.adjClose / then.adjClose - 1) * 1000) / 10 : null;
    });
  });
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>Market map</h1>
        <p>
          Every stock we cover on one page. Each gets the same space, because most pitches here are about companies too small
          to see on a normal market map.
        </p>
      </header>
      <Suspense fallback={<div className="card muted" style={{ minHeight: '100vh' }}>Drawing the map</div>}>
        <MarketMap tiles={tiles} />
      </Suspense>
    </div>
  );
}
