import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getServerEntitlement } from '@/lib/auth';
import { getAllAuthors, getLiveStore, getTaxonomyFacets, getTrackRecord } from '@/lib/repository';
import { formatDay, SITE_URL } from '@/lib/format';
import { COST_PCT_PER_SIDE, DEFAULT_RULES, simulate, STAKE_USD } from '@/engine/simulator';
import { isPreset, parseRules, PRESETS, toQuery } from '@/lib/simulator-rules';
import { LineChart } from '@/components/LineChart';
import { SimulatorControls } from '@/components/SimulatorControls';
import { TradeTable } from '@/components/TradeTable';
import { Pct, UpgradeNote } from '@/components/ui';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Strategy simulator',
  description:
    'Test what would have happened if you had followed public stock pitches: every call, one author, only after a dip, or with a stop. Compared with the same money in the S&P 500.',
  alternates: { canonical: `${SITE_URL}/simulator` },
};

type Search = Promise<Record<string, string | string[] | undefined>>;

async function Simulator({ searchParams }: { searchParams: Search }) {
  const [{ isPro }, params] = await Promise.all([getServerEntitlement(), searchParams]);
  const asked = parseRules(params);
  const allowed = isPro || isPreset(asked);
  const rules = allowed ? asked : DEFAULT_RULES;
  const store = getLiveStore();
  const { trades, skipped, summary, curve } = simulate(store.calls, store.dailyPrices, rules);
  const authors = getAllAuthors()
    .filter((a) => getTrackRecord(a.id).openCalls > 0)
    .map((a) => ({ slug: a.slug, name: a.firm }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const money = (v: number) => `$${v.toLocaleString('en-US')}`;

  return (
    <>
      <nav className={styles.presets} aria-label="Ready-made tests">
        {PRESETS.map((p) => (
          <Link
            key={p.label}
            href={`/simulator${toQuery(p.rules)}`}
            scroll={false}
            aria-current={toQuery(p.rules) === toQuery(rules) ? 'true' : undefined}
          >
            {p.label}
          </Link>
        ))}
      </nav>
      <div className={styles.grid}>
        <aside className="card">
          <SimulatorControls rules={rules} authors={authors} sectors={getTaxonomyFacets().sectors} locked={!isPro} />
        </aside>
        <div className={styles.result}>
          {!allowed && <UpgradeNote>Your own rules are part of Pro. Below is the free test of every long call.</UpgradeNote>}
          {summary ? (
            <>
              <section className="card">
                <h2 className={`display ${styles.headline}`}>
                  {money(STAKE_USD)} in each of {summary.count} {summary.count === 1 ? 'trade' : 'trades'} is now worth{' '}
                  {money(summary.finalUsd)}. The S&amp;P 500 would have made it {money(summary.benchmarkUsd)}.
                </h2>
                <LineChart
                  label="Return of the strategy compared with the S&P 500"
                  dates={curve.map((c) => c.date)}
                  series={[
                    { label: 'These rules', color: 'var(--series-1)', values: curve.map((c) => c.strategyPct) },
                    { label: 'Same dollars in the S&P 500', color: 'var(--series-2)', values: curve.map((c) => c.benchmarkPct) },
                  ]}
                  height={300}
                />
                <dl className={`figures ${styles.figures}`}>
                  <div>
                    <dt>Return</dt>
                    <dd>
                      <Pct value={summary.returnPct} />
                      <small>index {summary.benchmarkPct > 0 ? '+' : ''}{summary.benchmarkPct}%</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Trades that made money</dt>
                    <dd>
                      {summary.winRatePct}%<small>{summary.beatRatePct}% beat the index</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Typical trade</dt>
                    <dd>
                      <Pct value={summary.medianReturnPct} />
                      <small>median</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Worst fall</dt>
                    <dd>
                      <Pct value={summary.worstDrawdownPct} />
                      <small>from a peak</small>
                    </dd>
                  </div>
                </dl>
              </section>
              <p className={styles.caution}>
                <strong>Read this as a small sample.</strong> It covers {summary.count}{' '}
                {summary.count === 1 ? 'trade' : 'trades'} since {formatDay(summary.from)}. If you try enough rules, one will
                look brilliant by luck. A rule is worth trusting when it still works on calls published after you picked it.
              </p>
              <section>
                <div className="section-head">
                  <h2>Every trade</h2>
                  <p>
                    {skipped > 0 &&
                      `${skipped} matching ${skipped === 1 ? 'call was' : 'calls were'} left out because the price was never reached or the entry could not be verified. `}
                    Costs of {COST_PCT_PER_SIDE}% are charged each way. Short trades leave out borrowing fees, which can be
                    large.
                  </p>
                </div>
                <TradeTable key={toQuery(rules)} trades={trades} />
              </section>
            </>
          ) : (
            <div className="empty">No call matched these rules and traded. Loosen one of them to see a result.</div>
          )}
        </div>
      </div>
    </>
  );
}

export default function SimulatorPage({ searchParams }: { searchParams: Search }) {
  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>What if you had followed them?</h1>
        <p>
          Put the same amount into every matching call and compare it with the same dollars in the S&amp;P 500 on the same
          days. Losing calls are included, and nothing uses information from after the trade.
        </p>
      </header>
      <Suspense fallback={<div className="card muted">Running the test</div>}>
        <Simulator searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
