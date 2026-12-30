import type { Metadata } from 'next';
import Link from 'next/link';
import { getCallsForCompany, getLiveStore } from '@/lib/repository';
import { INSIDER_WINDOW_DAYS, summarizeInsiders } from '@/engine/signal-score';
import { formatDay, formatUsdCompact, SITE_URL } from '@/lib/format';
import { Pct, Side } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Insider buying in pitched stocks',
  description:
    'Which executives and large holders are buying the stocks that independent authors have pitched, from SEC Form 4 filings.',
  alternates: { canonical: `${SITE_URL}/insiders` },
};

export default function InsidersPage() {
  const { companies, lastUpdatedAt: asOf } = getLiveStore();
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
          Open-market purchases by executives, directors and large holders in the last {INSIDER_WINDOW_DAYS} days, for stocks
          that an author we track has written about. Sales are left out because most are planned or for taxes.
        </p>
      </header>
      <div className="table-card">
        <table className="data-table">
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
                  <Link href={`/stocks/${company.slug}`} style={{ display: 'inline-flex', gap: 9, fontWeight: 700 }}>
                    <span className="ticker-badge">{company.ticker}</span>
                    {company.name}
                  </Link>
                </td>
                <td className="num mono">{sum.buyers}</td>
                <td className="num mono">{formatUsdCompact(sum.buyUsd)}</td>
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
      <p className="muted small" style={{ marginTop: 14 }}>
        Source: SEC Form 4. Large holders of 10% or more also file this form, so a buyer is not always an employee.
      </p>
    </div>
  );
}
