import { INSIDER_WINDOW_DAYS, summarizeInsiders } from '@/engine/signal-score';
import { formatDay, formatPerson, formatUsdCompact } from '@/lib/format';
import type { InsiderTrade } from '@/lib/types';

export function InsiderTrades({ trades, asOf }: { trades: InsiderTrade[]; asOf: string }) {
  if (!trades.length) return null;
  const insiders = summarizeInsiders(trades, asOf);
  return (
    <section className="card" id="insiders">
      <h2>What insiders did</h2>
      <p style={{ margin: '0 0 14px' }}>
        {insiders.buyers
          ? `${insiders.buyers} ${insiders.buyers === 1 ? 'person' : 'people'} bought ${insiders.buyUsd ? formatUsdCompact(insiders.buyUsd) : 'shares'} on the open market in the last ${INSIDER_WINDOW_DAYS} days. `
          : `No open-market buying in the last ${INSIDER_WINDOW_DAYS} days. `}
        {insiders.sellUsd > 0 && `Sales came to ${formatUsdCompact(insiders.sellUsd)}, which is often routine.`}
      </p>
      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Who</th>
              <th>Action</th>
              <th className="num">Value</th>
            </tr>
          </thead>
          <tbody>
            {trades.slice(0, 12).map((t) => (
              <tr key={t.id}>
                <td>{formatDay(t.transactionDate)}</td>
                <td>
                  {formatPerson(t.insiderName)}
                  <div className="muted small">{t.insiderRole}</div>
                </td>
                <td className={t.transactionType === 'buy' ? 'up' : ''}>
                  <a href={t.filingUrl} target="_blank" rel="noopener" className="text-link">
                    {t.transactionType === 'buy' ? 'Bought' : 'Sold'}
                  </a>
                </td>
                <td className="num mono">{t.valueUsd ? formatUsdCompact(t.valueUsd) : <span className="muted">No price given</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
