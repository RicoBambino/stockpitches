import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CompareDesk } from '@/components/CompareDesk';
import { SITE_URL } from '@/lib/format';
import type { CoverageCard } from '@/lib/portfolio';
import { getCoverageCards } from '@/lib/repository';

export const metadata: Metadata = {
  title: 'Compare stocks',
  description:
    'Put up to four stocks side by side against the S&P 500: price, who pitched or shorted them, SEC checks, growth, valuation and insider buying.',
  alternates: { canonical: `${SITE_URL}/compare` },
};

/** The best-covered pair in each of the busiest sectors, so nobody starts from an empty page. */
function startingPairs(cards: CoverageCard[]): { sector: string; tickers: string[] }[] {
  const bySector = new Map<string, CoverageCard[]>();
  for (const c of cards) {
    if (c.calls.length && c.signal !== null) bySector.set(c.sector, [...(bySector.get(c.sector) ?? []), c]);
  }
  return [...bySector]
    .filter(([, list]) => list.length > 1)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 4)
    .map(([sector, list]) => ({
      sector,
      tickers: [...list]
        .sort((a, b) => b.calls.length - a.calls.length || b.signal! - a.signal!)
        .slice(0, 2)
        .map((c) => c.ticker),
    }));
}

export default function ComparePage() {
  const cards = getCoverageCards();
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>Compare stocks</h1>
        <p>Up to four side by side, against the S&P 500. The address keeps your choice, so you can share it.</p>
      </header>
      <Suspense fallback={<div className="card muted" style={{ minHeight: '100vh' }}>Loading the comparison</div>}>
        <CompareDesk cards={cards} pairs={startingPairs(cards)} />
      </Suspense>
    </div>
  );
}
