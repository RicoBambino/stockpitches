import type { Metadata } from 'next';
import Link from 'next/link';
import { getCalls, getLiveStore } from '@/lib/repository';
import { DEFAULT_RULES, simulate } from '@/engine/simulator';
import { toIdeaRow } from '@/lib/ideas';
import { formatDay, SITE_URL } from '@/lib/format';
import { Ledger } from '@/components/Ledger';
import { LineChart } from '@/components/LineChart';
import { Pct } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Short report tracker',
  description: 'Public short reports and what the stocks did next, measured against the index from the next market open.',
  alternates: { canonical: `${SITE_URL}/shorts` },
};

export default function ShortsPage() {
  const calls = getCalls().filter((c) => c.direction === 'short');
  const store = getLiveStore();
  const { summary, curve } = simulate(store.calls, store.dailyPrices, { ...DEFAULT_RULES, direction: 'short' });

  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>What happens after a short report?</h1>
        <p>
          Short sellers publish the case against a company. Even if you never bet against a stock, it is worth knowing when
          someone has written that case about one you own.
        </p>
      </header>
      {summary && (
        <section className="card" style={{ marginBottom: 28 }}>
          <h2 style={{ maxWidth: 640, marginBottom: 14 }}>
            Shorting every report since {formatDay(summary.from)} would have returned <Pct value={summary.returnPct} />. Only{' '}
            {summary.winRatePct}% of them made money, so a few large falls did most of the work.
          </h2>
          <LineChart
            label="Return from shorting every report compared with the S&P 500"
            dates={curve.map((c) => c.date)}
            series={[
              { label: 'Shorting every report', color: 'var(--series-1)', values: curve.map((c) => c.strategyPct) },
              { label: 'Same dollars in the S&P 500', color: 'var(--series-2)', values: curve.map((c) => c.benchmarkPct) },
            ]}
            height={260}
          />
          <p className="muted small" style={{ margin: '10px 0 0' }}>
            Hypothetical, from {summary.count} reports. Borrowing fees are left out and can be large. A short can lose more
            than you put in.
          </p>
        </section>
      )}
      <Ledger rows={calls.map(toIdeaRow)} />
      <p className="muted small" style={{ marginTop: 14 }}>
        Returns are shown from the short seller’s side: a stock that falls 20% counts as +20%.{' '}
        <Link href="/portfolio" className="text-link">
          Check whether a stock you own is on this list
        </Link>
      </p>
    </div>
  );
}
