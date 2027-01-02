import { coverWords, dividendChange, paidPct, THIN_PCT, type DividendPoint, type DividendView } from '@/engine/dividend';
import { COVER_TEXT } from '@/components/cover-text';
import { formatDay } from '@/lib/format';
import { formatUsdM, moneySign } from '@/lib/progress';
import styles from './DividendCard.module.css';

const SHOWN = 8;
/** Taller bars would flatten the rest, and past this point the exact height says nothing more. */
const TOP_PCT = 150;

const pctWords = (p: DividendPoint) => {
  const pct = paidPct(p);
  return pct === null ? 'below 0' : pct > 999 ? 'over 999%' : `${pct}%`;
};
const month = (end: string) => formatDay(end).replace(/ \d{1,2},/, '');

/** What a share is paid, in the money the company reports in. */
export function perShareWords({ perShare, currency }: DividendView): string | null {
  if (!perShare) return null;
  const amount = (v: number) => `${moneySign(currency)}${Number(v.toFixed(4))}`;
  const { now, yearAgo, span } = perShare;
  const than = span === 'quarter' ? 'the same quarter a year earlier' : 'the year before';
  const change = !yearAgo ? '' : Math.abs(now - yearAgo) < 0.0005 ? `, the same as ${than}` : `, ${now > yearAgo ? 'up' : 'down'} from ${amount(yearAgo)} ${than}`;
  return `The latest ${span} brought ${amount(now)} a share${change}.`;
}

/** Whether what comes in pays for what goes out to the owners, report by report. */
export function DividendCard({ name, view }: { name: string; view: DividendView | null }) {
  if (!view) return null;
  const { now, basis, currency } = view;
  const points = view.points.slice(-SHOWN);
  const { word, tone } = COVER_TEXT[now.status];
  const change = dividendChange(view);
  return (
    <section className="card" id="dividend">
      <h2>Is the dividend covered?</h2>
      <p className={styles.lead}>
        <strong className={tone}>{word}.</strong> {coverWords(view, now)} over the twelve months to {formatDay(now.end)}.
        {change === 'cut' && ' The dividend was cut in this report.'}
      </p>
      {perShareWords(view) && <p className={styles.rate}>{perShareWords(view)}</p>}
      {points.length > 1 && (
        <div className={styles.chart} role="img" aria-label={`Share of the ${basis} of ${name} paid out as dividends, by report. ${points.map((p) => `${month(p.end)}: ${pctWords(p)}`).join(', ')}.`}>
          <span className={styles.line} style={{ bottom: `calc(24px + (100% - 48px) * ${100 / TOP_PCT})` }}>
            All of it
          </span>
          {points.map((p) => {
            const pct = paidPct(p);
            const height = pct === null ? TOP_PCT : Math.min(TOP_PCT, pct);
            return (
              <div key={p.end} className={styles.column} title={`Twelve months to ${formatDay(p.end)}: paid ${formatUsdM(p.paidM, currency)}, ${basis} ${formatUsdM(p.earnedM, currency)}`}>
                <span className={styles.value}>{pctWords(p)}</span>
                <span className={styles.track}>
                  <span className={`${styles.bar} ${styles[p.status]}`} style={{ height: `${Math.max(2, (height / TOP_PCT) * 100)}%` }} />
                </span>
                <span className={styles.when}>{month(p.end)}</span>
              </div>
            );
          })}
        </div>
      )}
      <details className={styles.table}>
        <summary>See the amounts</summary>
        <div className="table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Twelve months to</th>
                <th className="num">Paid to owners</th>
                <th className="num">{basis[0].toUpperCase() + basis.slice(1)}</th>
                <th className="num">Paid out</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((p) => (
                <tr key={p.end}>
                  <td>{formatDay(p.end)}</td>
                  <td className="num mono">{formatUsdM(p.paidM, currency)}</td>
                  <td className="num mono">{formatUsdM(p.earnedM, currency)}</td>
                  <td className="num mono">{pctWords(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <p className="muted small" style={{ marginBottom: 0 }}>
        {basis === 'free cash flow'
          ? 'Free cash flow is the cash left after running the business and investing in it.'
          : basis === 'net profit'
            ? 'For a bank or an insurer we compare with profit, because its cash flow follows deposits and claims.'
            : 'For a property company we compare with operating cash flow, because it grows by buying buildings.'}{' '}
        Above {THIN_PCT}% we call it little to spare. Buybacks are not counted.
      </p>
    </section>
  );
}
