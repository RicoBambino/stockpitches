import { FilingHistory } from '@/components/FilingHistory';
import type { FinancialHistory } from '@/engine/financial-history';
import { currencyName, formatDay } from '@/lib/format';
import { chartMetrics, describeLatest, formatSharesM, formatUsdM, thenAndNow, type Standing } from '@/lib/progress';
import styles from './FilingHistory.module.css';

/** The earliest call on the stock. `first` is true when others followed. */
export interface FirstCall {
  date: string;
  author: string;
  first: boolean;
}

interface Row {
  label: string;
  note: string;
  read: (s: Standing) => number | null;
  format: (v: number, currency?: string) => string;
  /** Whether a higher number is good for the business. */
  higherIsBetter: boolean;
  difference: (now: number, then: number, currency?: string) => string;
}

const signed = (v: number, unit: string) => `${v > 0 ? '+' : ''}${Math.round(v * 10) / 10}${unit}`;

const ROWS: Row[] = [
  {
    label: 'Revenue growth',
    note: 'latest quarter against a year earlier',
    read: (s) => s.growthPct,
    format: (v) => `${v}%`,
    higherIsBetter: true,
    difference: (now, then) => signed(now - then, ' pts'),
  },
  {
    label: 'Operating margin',
    note: 'over twelve months',
    read: (s) => (s.marginPct !== null && Math.abs(s.marginPct) <= 200 ? s.marginPct : null),
    format: (v) => `${v}%`,
    higherIsBetter: true,
    difference: (now, then) => signed(now - then, ' pts'),
  },
  {
    label: 'Free cash flow',
    note: 'over twelve months',
    read: (s) => s.fcfUsdM,
    format: formatUsdM,
    higherIsBetter: true,
    difference: (now, then, currency) => `${now > then ? '+' : ''}${formatUsdM(now - then, currency)}`,
  },
  {
    label: 'Share count',
    note: 'more shares means each one owns less',
    read: (s) => s.sharesM,
    format: formatSharesM,
    higherIsBetter: false,
    difference: (now, then) => signed((now / then - 1) * 100, '%'),
  },
];

/** What the filings said when the stock was first pitched, next to what they say today. */
function ThenAndNow({ history, call }: { history: FinancialHistory; call: FirstCall }) {
  const result = thenAndNow(history, call.date);
  if (!result) return null;
  const { then, now, reportsSince } = result;
  if (!reportsSince) {
    return (
      <p className="muted small">
        The company has not reported since {call.author} wrote about it on {formatDay(call.date)}. When it does, this page
        will show what changed.
      </p>
    );
  }
  const rows = ROWS.flatMap((r) => {
    const a = r.read(then);
    const b = r.read(now);
    return a === null || b === null ? [] : [{ ...r, a, b }];
  });
  if (!rows.length) return null;
  return (
    <div className={`table-card ${styles.table}`}>
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">Since the {call.first ? 'first ' : ''}call</th>
            <th scope="col" className="num">
              Then <small>filed {formatDay(then.filed!)}</small>
            </th>
            <th scope="col" className="num">
              Now <small>filed {formatDay(now.filed!)}</small>
            </th>
            <th scope="col" className="num">
              Change
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const same = r.format(r.a, history.currency) === r.format(r.b, history.currency);
            const better = r.b > r.a === r.higherIsBetter;
            return (
              <tr key={r.label}>
                <td>
                  <strong>{r.label}</strong>
                  <small>{r.note}</small>
                </td>
                <td className="num mono">{r.format(r.a, history.currency)}</td>
                <td className="num mono">{r.format(r.b, history.currency)}</td>
                <td className="num">
                  {same ? (
                    <span className="muted">No change</span>
                  ) : (
                    <span className={better ? 'up' : 'down'}>
                      <span className="mono">{r.difference(r.b, r.a, history.currency)}</span>
                      <small>{better ? 'Better' : 'Worse'}</small>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function FilingProgress({
  history,
  name,
  call,
}: {
  history: FinancialHistory;
  name: string;
  call: FirstCall | null;
}) {
  const metrics = chartMetrics(history);
  if (!metrics.length) return null;
  return (
    <section className="card">
      <h2>{call ? 'Has the business kept up?' : `What ${name} has reported`}</h2>
      <p>{describeLatest(history)}</p>
      {call && <ThenAndNow history={history} call={call} />}
      <FilingHistory history={history} metrics={metrics} since={call?.date ?? null} />
      <p className="muted small" style={{ marginBottom: 0 }}>
        Straight from the company’s SEC filings.
        {history.currency && ` ${name} reports in ${currencyName(history.currency)}.`}
        {metrics.includes('shares') && history.basis === 'quarter' && ' For the last quarter of a year, companies only file the share count as an average for the full year.'}
      </p>
    </section>
  );
}
