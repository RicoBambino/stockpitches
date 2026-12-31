import type { Metadata } from 'next';
import Link from 'next/link';
import { GROUP_DAYS, largestPurchases } from '@/engine/insider-groups';
import { INSIDER_WINDOW_DAYS, summarizeInsiders } from '@/engine/signal-score';
import { getMarketBuys, getReadDays } from '@/lib/deeper';
import { formatDay, formatUsdCompact, SITE_URL } from '@/lib/format';
import type { MarketGroup } from '@/lib/inbox';
import { getMarketGroups } from '@/lib/market-groups';
import { pageOf } from '@/lib/outside';
import { getCallsForCompany, getLiveStore } from '@/lib/repository';
import { MarketSwitch } from '@/components/MarketSwitch';
import { Pct, Side } from '@/components/ui';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Insider buying across the US market',
  description:
    'Stocks that several executives and directors bought in the same weeks, the largest purchases by people at the top, and insider buying in the stocks our authors write about. From SEC Form 4 filings.',
  alternates: { canonical: `${SITE_URL}/insiders` },
};

const FIRST = 12;
const PEOPLE = 3;
const TOP = 10;

const shortDay = (day: string) => formatDay(day).replace(/, \d{4}$/, '');

function Group({ group: g }: { group: MarketGroup }) {
  const more = g.people.length - PEOPLE;
  return (
    <li className="card">
      <Link href={`/stocks/${g.companySlug}#insiders`} prefetch={false} className={styles.name}>
        <span className="ticker-badge">{g.ticker}</span>
        {g.companyName}
      </Link>
      <p className={styles.sum}>
        <strong>{g.people.length} people</strong> bought <strong>{formatUsdCompact(g.usd)}</strong>
        <span className="muted small">{g.from === g.to ? shortDay(g.to) : `${shortDay(g.from)} to ${shortDay(g.to)}`}</span>
      </p>
      <ul className={styles.people}>
        {g.people.slice(0, PEOPLE).map((p) => (
          <li key={p.who}>
            <span>
              <a href={p.url} target="_blank" rel="noopener">
                {p.who}
              </a>
              <span className="muted small">{p.role}</span>
            </span>
            <span className="mono">{formatUsdCompact(p.usd)}</span>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="muted small">And {more} more.</p>}
    </li>
  );
}

export default function InsidersPage() {
  const { companies, lastUpdatedAt: asOf } = getLiveStore();
  const read = getReadDays();
  const groups = getMarketGroups();
  const largest = largestPurchases(getMarketBuys(), TOP * 2)
    .flatMap((b) => {
      const page = pageOf(b.ticker);
      return page ? [{ ...b, page }] : [];
    })
    .slice(0, TOP);
  const rows = companies
    .map((company) => ({
      company,
      sum: summarizeInsiders(company.insiderTrades ?? [], asOf),
      call: getCallsForCompany(company.id)[0],
    }))
    .filter((r) => r.sum.buyers > 0)
    // Several people buying says more than one large holder adding.
    .sort((a, b) => b.sum.buyers - a.sum.buyers || b.sum.buyUsd - a.sum.buyUsd);

  return (
    <div className="container page-shell">
      <header className="page-head">
        <h1>Who is buying their own stock?</h1>
        <p>
          We read every purchase that executives and directors of US-listed companies report to the SEC. One person can have many reasons to
          buy. Three or more within {GROUP_DAYS} days is rare.
        </p>
      </header>

      <div className="card">
        <MarketSwitch />
      </div>

      {groups.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Several insiders at once</h2>
            <p>
              Newest first. {groups.length} groups since {formatDay(read[0])}. Purchases under a fixed plan, and offerings where everybody paid the
              same price, are left out.
            </p>
          </div>
          <ul className={styles.groups}>
            {groups.slice(0, FIRST).map((g) => (
              <Group key={g.id} group={g} />
            ))}
          </ul>
          {groups.length > FIRST && (
            <details className={styles.more}>
              <summary>Show {groups.length - FIRST} earlier groups</summary>
              <ul className={styles.groups}>
                {groups.slice(FIRST).map((g) => (
                  <Group key={g.id} group={g} />
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {largest.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Largest purchases at the top</h2>
            <p>Chief executives, finance chiefs, presidents and chairs, since {formatDay(read[0])}.</p>
          </div>
          <div className="table-card">
            <table className={`data-table ${styles.wide}`}>
              <thead>
                <tr>
                  <th>Stock</th>
                  <th>Who</th>
                  <th className="num">Bought</th>
                  <th className="num">Added to their stake</th>
                  <th>Latest</th>
                </tr>
              </thead>
              <tbody>
                {largest.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <Link href={`/stocks/${b.page.slug}#insiders`} prefetch={false} className={styles.name}>
                        <span className="ticker-badge">{b.ticker}</span>
                        {b.page.name}
                      </Link>
                    </td>
                    <td>
                      <a href={b.url} target="_blank" rel="noopener" className="text-link">
                        {b.who}
                      </a>
                      <div className="muted small">{b.role}</div>
                    </td>
                    <td className="num mono">{formatUsdCompact(b.usd)}</td>
                    <td className="num mono">{b.addedPct === null ? (b.first ? 'First purchase' : '') : b.addedPct < 1 ? 'Under 1%' : `${Math.round(b.addedPct)}%`}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatDay(b.on)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2>In stocks our authors write about</h2>
          <p>Open-market purchases in the last {INSIDER_WINDOW_DAYS} days, next to the call.</p>
        </div>
        <div className="table-card">
          <table className={`data-table ${styles.wide}`}>
            <thead>
              <tr>
                <th>Stock</th>
                <th className="num">Buyers</th>
                <th className="num">Bought</th>
                <th>Latest</th>
                <th>The pitch</th>
                <th className="num">Versus index</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ company, sum, call }) => (
                <tr key={company.id}>
                  <td>
                    <Link href={`/stocks/${company.slug}#insiders`} className={styles.name}>
                      <span className="ticker-badge">{company.ticker}</span>
                      {company.name}
                    </Link>
                  </td>
                  <td className="num mono">{sum.buyers}</td>
                  <td className="num mono">{sum.buyUsd ? formatUsdCompact(sum.buyUsd) : <span className="muted">No price given</span>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatDay(sum.latestBuyDate!)}</td>
                  <td>
                    {call ? (
                      <>
                        <Side direction={call.direction} />{' '}
                        <Link href={`/authors/${call.authorSlug}`} className="muted">
                          {call.authorFirm}
                        </Link>
                      </>
                    ) : (
                      <span className="muted">Mentioned, no call</span>
                    )}
                  </td>
                  <td className="num">{call ? <Pct value={call.alphaPct} /> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="muted small" style={{ marginTop: 14 }}>
        Source: SEC Form 4, read up to {formatDay(read.at(-1) ?? asOf)}. Sales are left out because most are planned or for taxes. The last table
        includes holders of 10% or more, who file the same form. Insiders are often early and sometimes wrong.
      </p>
    </div>
  );
}
