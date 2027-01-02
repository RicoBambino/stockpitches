import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ValuationDesk } from '@/components/ValuationDesk';
import { SITE_URL } from '@/lib/format';
import { getValuationBases } from '@/lib/repository';
import { pricedIn, START_MULTIPLE, START_WANT, START_YEARS } from '@/lib/valuation';

export const metadata: Metadata = {
  title: 'What has to be true for a stock price to pay off',
  description:
    'Pick a stock and see how fast its revenue has to grow for you to earn the return you want, next to what its SEC filings show. Change every assumption.',
  alternates: { canonical: `${SITE_URL}/valuation` },
};

export default function ValuationPage() {
  const bases = getValuationBases();
  const rows = pricedIn(bases);
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>What has to be true?</h1>
        <p>
          Every price is a bet on the future. Pick a stock, say what you expect, and see the return that gives you, or work
          backwards from the return you want.
        </p>
      </header>
      <Suspense fallback={<div className="card muted" style={{ minHeight: '100vh' }}>Loading the calculator</div>}>
        <ValuationDesk bases={bases} first={rows[0]?.slug ?? bases[0].slug} />
      </Suspense>

      <section className="section">
        <div className="section-head">
          <div>
            <h2>What each price needs</h2>
            <p>
              The yearly revenue growth that would earn a buyer {START_WANT}% a year, if the margin stays where it is and the
              stock trades at {START_MULTIPLE} times profit in {START_YEARS} years. The same rule for every company, so the gaps
              can be compared. Lenders, property companies and companies without a normal profit are left out.
            </p>
          </div>
        </div>
        <div className="table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Stock</th>
                <th className="num">Needs</th>
                <th className="num">Last year</th>
                <th className="num">Gap</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const gap = Math.round((r.growthPct - r.neededPct) * 10) / 10;
                return (
                  <tr key={r.ticker}>
                    <td>
                      <Link href={`/valuation?stock=${r.slug}`} className="text-link">
                        {r.ticker}
                      </Link>
                      <div className="muted small">{r.name}</div>
                    </td>
                    <td className="num mono">{r.neededPct}%</td>
                    <td className="num mono">{r.growthPct}%</td>
                    <td className={`num mono ${gap >= 0 ? 'up' : 'down'}`}>
                      {gap > 0 && '+'}
                      {gap} pts
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          Where the need is below zero, revenue could shrink and still pay off. A gap below zero means the price counts on growth
          the company did not show last year. That can still happen, and one good year can flatter a company too. A rough guide to
          what a price assumes, not a forecast or advice.
        </p>
      </section>
    </div>
  );
}
