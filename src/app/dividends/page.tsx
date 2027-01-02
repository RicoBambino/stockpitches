import type { Metadata } from 'next';
import { THIN_PCT } from '@/engine/dividend';
import { DividendList } from '@/components/DividendList';
import { getDividendRows } from '@/lib/dividends';
import { SITE_URL } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Is the dividend covered?',
  description: 'Which US-listed companies earn the dividend they pay, which have little to spare, and which pay out more than comes in. From SEC filings.',
  alternates: { canonical: `${SITE_URL}/dividends` },
};

export default function DividendsPage() {
  const rows = getDividendRows();
  const short = rows.filter((r) => r.status === 'short').length;
  return (
    <div className="container page-shell" style={{ maxWidth: 1000 }}>
      <header className="page-head">
        <h1>Is the dividend covered?</h1>
        <p>
          A dividend is only as safe as the cash behind it. Of the {rows.length} we can check, {short} paid out more than came in over their
          latest twelve months.
        </p>
      </header>
      <DividendList rows={rows} />
      <p className="muted small" style={{ marginTop: 14 }}>
        Dividends are measured against free cash flow. For banks, insurers and utilities it is net profit, and for landlords operating cash flow,
        because free cash flow misleads there. Above {THIN_PCT}% we say there is little to spare. One bad year does not end a dividend, and a covered one can
        still be cut. Source: SEC filings.
      </p>
    </div>
  );
}
